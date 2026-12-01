use anchor_lang::prelude::*;
use phoenix_rise::ix::market_order::{create_place_market_order_ix, MarketOrderParams};
use phoenix_rise::ix::types::{OrderFlags, SelfTradeBehavior};

use crate::constants::{BASKET_SEED, CLIENT_ORDER_ACTION_OPEN, CONFIG_SEED, MAX_LEGS};
use crate::error::EquinoxError;
use crate::events::{BasketOpened, LegFilled};
use crate::phoenix::{
    invoke_phoenix_ix, orderbook_asset_id, require_basket_trader_account, split_remaining_accounts,
    PHOENIX_GLOBAL_CONFIGURATION, PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM_ID,
};
use crate::state::Config;
use crate::types::{OpenLeg, TraderIndexCounts};

/// Accounts per leg in `remaining_accounts`: `[orderbook, spline_collection]`.
pub const OPEN_ACCOUNTS_PER_LEG: usize = 2;

/// Open every leg of a basket in one instruction. Each leg is an
/// immediate-or-cancel market order signed by the basket PDA that must fill in
/// full within its price limit. If any leg fails, the whole transaction, and
/// every leg in it, reverts.
///
/// Remaining accounts:
/// `[global_trader_index.., active_trader_buffer.., (orderbook, spline_collection) per leg]`.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct Open<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ EquinoxError::ProgramPaused)]
    pub config: Account<'info, Config>,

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
}

pub fn handle_open<'info>(
    ctx: Context<'info, Open<'info>>,
    basket_id: u64,
    legs: Vec<OpenLeg>,
    trader_index_counts: TraderIndexCounts,
) -> Result<()> {
    require!(
        !legs.is_empty() && legs.len() <= MAX_LEGS as usize,
        EquinoxError::InvalidLegCount
    );
    for leg in &legs {
        require!(leg.num_base_lots > 0, EquinoxError::ZeroLegSize);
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

    for (index, (leg, market)) in legs
        .iter()
        .zip(leg_accounts.chunks_exact(OPEN_ACCOUNTS_PER_LEG))
        .enumerate()
    {
        let orderbook: &AccountInfo<'_> = &market[0];
        let spline_collection = &market[1];
        let asset_id = orderbook_asset_id(orderbook)?;

        let order_ix = create_place_market_order_ix(
            MarketOrderParams::builder()
                .trader(basket_key)
                .trader_account(trader_account_key)
                .perp_asset_map(accounts.perp_asset_map.key())
                .orderbook(orderbook.key())
                .spline_collection(spline_collection.key())
                .global_trader_index(gti_keys.clone())
                .active_trader_buffer(atb_keys.clone())
                .side(leg.side.open_side())
                .price_in_ticks(leg.limit_price_in_ticks)
                .num_base_lots(leg.num_base_lots)
                .min_base_lots_to_fill(leg.num_base_lots)
                .self_trade_behavior(SelfTradeBehavior::Abort)
                .client_order_id(client_order_id(basket_id, CLIENT_ORDER_ACTION_OPEN, index))
                .order_flags(OrderFlags::None)
                .build()
                .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?,
        )
        .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?;

        infos.truncate(base_info_count);
        infos.push(orderbook.clone());
        infos.push(spline_collection.clone());
        invoke_phoenix_ix(order_ix, &infos, &[seeds])?;

        emit!(LegFilled {
            basket: basket_key,
            asset_id,
            side: leg.side,
            num_base_lots: leg.num_base_lots,
        });
    }

    emit!(BasketOpened {
        owner: owner_key,
        basket: basket_key,
        basket_id,
        leg_count: legs.len() as u8,
    });
    Ok(())
}

/// Reject the same orderbook appearing twice; each leg is one market.
pub(crate) fn require_distinct_orderbooks(leg_accounts: &[AccountInfo]) -> Result<()> {
    let orderbooks: Vec<Pubkey> = leg_accounts
        .chunks_exact(OPEN_ACCOUNTS_PER_LEG)
        .map(|market| market[0].key())
        .collect();
    for (i, key) in orderbooks.iter().enumerate() {
        require!(
            !orderbooks[i + 1..].contains(key),
            EquinoxError::DuplicateMarket
        );
    }
    Ok(())
}

/// `basket_id << 16 | action << 8 | leg_index`, so fills trace back to the
/// basket action and leg that produced them.
pub(crate) fn client_order_id(basket_id: u64, action: u128, leg_index: usize) -> u128 {
    ((basket_id as u128) << 16) | (action << 8) | (leg_index as u128 & 0xff)
}
