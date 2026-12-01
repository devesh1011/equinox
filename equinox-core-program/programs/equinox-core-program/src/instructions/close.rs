use anchor_lang::prelude::*;
use phoenix_rise::ix::market_order::{create_place_market_order_ix, MarketOrderParams};
use phoenix_rise::ix::types::{OrderFlags, SelfTradeBehavior, Side};

use crate::constants::{BASKET_SEED, CLIENT_ORDER_ACTION_CLOSE, MAX_LEGS};
use crate::error::EquinoxError;
use crate::events::BasketClosed;
use crate::instructions::open::{
    client_order_id, require_distinct_orderbooks, OPEN_ACCOUNTS_PER_LEG,
};
use crate::phoenix::{
    invoke_phoenix_ix, orderbook_asset_id, require_basket_trader_account, split_remaining_accounts,
    HawkeyeViewAccounts, HAWKEYE_ID, PHOENIX_GLOBAL_CONFIGURATION, PHOENIX_LOG_AUTHORITY,
    PHOENIX_PROGRAM_ID,
};
use crate::types::{CloseLeg, TraderIndexCounts};

/// Close every position in a basket in one instruction.
///
/// For each listed market, the position's side and size are read on-chain
/// through Hawkeye, never taken from the client. A reduce-only
/// immediate-or-cancel order closes it in full within the leg's price limit.
/// Afterwards Hawkeye must report zero open positions for the basket, so a
/// close either flattens the whole basket or reverts.
///
/// Remaining accounts:
/// `[global_trader_index.., active_trader_buffer.., (orderbook, spline_collection) per leg]`.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct Close<'info> {
    pub owner: Signer<'info>,

    /// CHECK: The basket PDA, bound to `owner` and `basket_id` by seeds. It is
    /// the Phoenix trader authority and signs each order.
    #[account(seeds = [BASKET_SEED, owner.key().as_ref(), &basket_id.to_le_bytes()], bump)]
    pub basket: UncheckedAccount<'info>,

    /// CHECK: Checked in the handler to be the Phoenix trader account derived
    /// from `basket`. Phoenix validates and updates its contents.
    #[account(mut)]
    pub basket_trader_account: UncheckedAccount<'info>,

    /// CHECK: Phoenix perp asset map. Owned by Phoenix, which validates it.
    #[account(mut, owner = PHOENIX_PROGRAM_ID)]
    pub perp_asset_map: UncheckedAccount<'info>,

    /// CHECK: Fixed Phoenix log authority address.
    #[account(address = PHOENIX_LOG_AUTHORITY)]
    pub phoenix_log_authority: UncheckedAccount<'info>,

    /// CHECK: Fixed Phoenix global configuration address.
    #[account(mut, address = PHOENIX_GLOBAL_CONFIGURATION)]
    pub phoenix_global_config: UncheckedAccount<'info>,

    /// CHECK: Phoenix program, checked by address.
    #[account(address = PHOENIX_PROGRAM_ID)]
    pub phoenix_program: UncheckedAccount<'info>,

    /// CHECK: Hawkeye (Phoenix's read-only view program), checked by address.
    #[account(address = HAWKEYE_ID)]
    pub hawkeye_program: UncheckedAccount<'info>,
}

pub fn handle_close<'info>(
    ctx: Context<'info, Close<'info>>,
    basket_id: u64,
    legs: Vec<CloseLeg>,
    trader_index_counts: TraderIndexCounts,
) -> Result<()> {
    require!(
        !legs.is_empty() && legs.len() <= MAX_LEGS as usize,
        EquinoxError::InvalidLegCount
    );
    for leg in &legs {
        require!(leg.limit_price_in_ticks > 0, EquinoxError::ZeroPriceLimit);
    }

    let accounts = &ctx.accounts;
    let basket_key = accounts.basket.key();
    let trader_account_key = accounts.basket_trader_account.key();
    require_basket_trader_account(&basket_key, &trader_account_key)?;

    let (trader_index, leg_accounts) = split_remaining_accounts(
        ctx.remaining_accounts,
        trader_index_counts,
        OPEN_ACCOUNTS_PER_LEG,
        legs.len(),
    )?;
    require_distinct_orderbooks(leg_accounts)?;

    let hawkeye = HawkeyeViewAccounts {
        hawkeye_program: &accounts.hawkeye_program,
        phoenix_program: &accounts.phoenix_program,
        global_config: &accounts.phoenix_global_config,
        perp_asset_map: &accounts.perp_asset_map,
        trader_account: &accounts.basket_trader_account,
        trader_index: &trader_index,
    };
    let hawkeye_infos = hawkeye.account_infos();

    let owner_key = accounts.owner.key();
    let id_bytes = basket_id.to_le_bytes();
    let bump = [ctx.bumps.basket];
    let seeds: &[&[u8]] = &[BASKET_SEED, owner_key.as_ref(), &id_bytes, &bump];
    let gti_keys = trader_index.global_trader_index_keys();
    let atb_keys = trader_index.active_trader_buffer_keys();

    // Account infos shared by every leg's order; each leg appends its market.
    let mut infos = Vec::with_capacity(
        8 + trader_index.global_trader_index.len() + trader_index.active_trader_buffer.len(),
    );
    infos.push(accounts.phoenix_program.to_account_info());
    infos.push(accounts.phoenix_log_authority.to_account_info());
    infos.push(accounts.phoenix_global_config.to_account_info());
    infos.push(accounts.basket.to_account_info());
    infos.push(accounts.basket_trader_account.to_account_info());
    infos.push(accounts.perp_asset_map.to_account_info());
    infos.extend(trader_index.all().cloned());
    let base_info_count = infos.len();

    let mut legs_closed: u8 = 0;
    for (index, (leg, market)) in legs
        .iter()
        .zip(leg_accounts.chunks_exact(OPEN_ACCOUNTS_PER_LEG))
        .enumerate()
    {
        let orderbook = &market[0];
        let spline_collection = &market[1];
        let asset_id = orderbook_asset_id(orderbook)?;

        let position = hawkeye.view_asset(asset_id, &hawkeye_infos)?;
        if position.base_lots == 0 {
            continue;
        }
        let (side, size) = if position.base_lots > 0 {
            (Side::Ask, position.base_lots.unsigned_abs())
        } else {
            (Side::Bid, position.base_lots.unsigned_abs())
        };

        let order_ix = create_place_market_order_ix(
            MarketOrderParams::builder()
                .trader(basket_key)
                .trader_account(trader_account_key)
                .perp_asset_map(accounts.perp_asset_map.key())
                .orderbook(orderbook.key())
                .spline_collection(spline_collection.key())
                .global_trader_index(gti_keys.clone())
                .active_trader_buffer(atb_keys.clone())
                .side(side)
                .price_in_ticks(leg.limit_price_in_ticks)
                .num_base_lots(size)
                .min_base_lots_to_fill(size)
                .self_trade_behavior(SelfTradeBehavior::Abort)
                .client_order_id(client_order_id(basket_id, CLIENT_ORDER_ACTION_CLOSE, index))
                .order_flags(OrderFlags::ReduceOnly)
                .build()
                .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?,
        )
        .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?;

        infos.truncate(base_info_count);
        infos.push(orderbook.clone());
        infos.push(spline_collection.clone());
        invoke_phoenix_ix(order_ix, &infos, &[seeds])?;

        legs_closed = legs_closed
            .checked_add(1)
            .ok_or(EquinoxError::MathOverflow)?;
    }

    let margin = hawkeye.view_margin(&hawkeye_infos)?;
    require!(
        margin.position_count == 0,
        EquinoxError::PositionsRemainAfterClose
    );

    emit!(BasketClosed {
        owner: owner_key,
        basket: basket_key,
        basket_id,
        legs_closed,
    });
    Ok(())
}
