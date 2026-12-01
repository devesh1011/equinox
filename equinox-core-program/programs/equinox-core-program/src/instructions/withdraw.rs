use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use phoenix_rise::ix::withdraw_funds::{create_withdraw_funds_ix, WithdrawFundsParams};

use crate::constants::BASKET_SEED;
use crate::error::EquinoxError;
use crate::events::BasketWithdrawn;
use crate::instructions::payout::{pay_out_to_owner, PayoutAccounts};
use crate::phoenix::{
    invoke_phoenix_ix, require_basket_trader_account, split_remaining_accounts, EMBER_PROGRAM_ID,
    PHOENIX_GLOBAL_CONFIGURATION, PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM_ID,
};
use crate::types::TraderIndexCounts;

/// Request collateral out of the basket's Phoenix account and pay out to the
/// owner whatever the basket holds, in one instruction:
/// 1. The basket PDA withdraws `collateral_amount` from Phoenix into the
///    basket's collateral token account. Phoenix enforces that only free
///    collateral can leave.
/// 2. Everything in the basket's token accounts is unwrapped through Ember and
///    transferred to the owner as USDC (see `payout`).
///
/// Phoenix may queue a USDC withdrawal when its exchange-wide withdrawal
/// budget is exhausted. A queued request releases nothing now and does not
/// revert; Phoenix pays it into the basket's collateral account when the queue
/// processes it, and the owner collects it with `claim`. The emitted
/// `BasketWithdrawn` event reports `collateral_released = 0` in that case.
///
/// Remaining accounts: `[global_trader_index.., active_trader_buffer..]`.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,

    /// CHECK: The basket PDA, bound to `owner` and `basket_id` by seeds. It is
    /// the Phoenix trader authority and signs the withdraw, the unwrap and the
    /// transfer.
    #[account(seeds = [BASKET_SEED, owner.key().as_ref(), &basket_id.to_le_bytes()], bump)]
    pub basket: UncheckedAccount<'info>,

    /// CHECK: Checked in the handler to be the Phoenix trader account derived
    /// from `basket`. Phoenix validates and updates its contents.
    #[account(mut)]
    pub basket_trader_account: UncheckedAccount<'info>,

    /// USDC destination. Must belong to the owner, so funds can only leave a
    /// basket to its owner.
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_usdc: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = collateral_mint,
        associated_token::authority = basket,
        associated_token::token_program = token_program,
    )]
    pub basket_collateral: Account<'info, TokenAccount>,

    /// The basket's USDC account, where Ember pays out before the transfer to
    /// the owner.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = basket,
        associated_token::token_program = token_program,
    )]
    pub basket_usdc: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// Phoenix collateral mint. Ember burns from it, so it is writable.
    #[account(mut)]
    pub collateral_mint: Account<'info, Mint>,

    /// CHECK: Ember state PDA. Its address is derived by the Rise SDK
    /// builder, and Ember validates it.
    pub ember_state: UncheckedAccount<'info>,

    /// CHECK: Ember vault PDA. Its address is derived by the Rise SDK
    /// builder, and Ember validates it.
    #[account(mut)]
    pub ember_vault: UncheckedAccount<'info>,

    /// CHECK: Phoenix perp asset map. Owned by Phoenix, which validates it.
    #[account(mut, owner = PHOENIX_PROGRAM_ID)]
    pub perp_asset_map: UncheckedAccount<'info>,

    /// CHECK: Phoenix global vault for the collateral mint. Phoenix validates it.
    #[account(mut)]
    pub global_vault: UncheckedAccount<'info>,

    /// CHECK: Phoenix withdraw queue. Phoenix validates it.
    #[account(mut)]
    pub withdraw_queue: UncheckedAccount<'info>,

    /// CHECK: Fixed Phoenix log authority address.
    #[account(address = PHOENIX_LOG_AUTHORITY)]
    pub phoenix_log_authority: UncheckedAccount<'info>,

    /// CHECK: Fixed Phoenix global configuration address.
    #[account(mut, address = PHOENIX_GLOBAL_CONFIGURATION)]
    pub phoenix_global_config: UncheckedAccount<'info>,

    /// CHECK: Phoenix program, checked by address.
    #[account(address = PHOENIX_PROGRAM_ID)]
    pub phoenix_program: UncheckedAccount<'info>,

    /// CHECK: Ember program, checked by address.
    #[account(address = EMBER_PROGRAM_ID)]
    pub ember_program: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw<'info>(
    mut ctx: Context<'info, Withdraw<'info>>,
    basket_id: u64,
    collateral_amount: u64,
    trader_index_counts: TraderIndexCounts,
) -> Result<()> {
    require!(collateral_amount > 0, EquinoxError::ZeroAmount);

    let basket_key = ctx.accounts.basket.key();
    require_basket_trader_account(&basket_key, &ctx.accounts.basket_trader_account.key())?;
    let (trader_index, _) =
        split_remaining_accounts(ctx.remaining_accounts, trader_index_counts, 0, 0)?;

    let owner_key = ctx.accounts.owner.key();
    let id_bytes = basket_id.to_le_bytes();
    let bump = [ctx.bumps.basket];
    let seeds: &[&[u8]] = &[BASKET_SEED, owner_key.as_ref(), &id_bytes, &bump];

    // 1. Phoenix: basket trader account -> basket collateral account, or a
    //    queued request that Phoenix settles there later.
    let collateral_before = ctx.accounts.basket_collateral.amount;
    let withdraw_ix = create_withdraw_funds_ix(
        WithdrawFundsParams::builder()
            .trader(basket_key)
            .trader_account(ctx.accounts.basket_trader_account.key())
            .perp_asset_map(ctx.accounts.perp_asset_map.key())
            .global_vault(ctx.accounts.global_vault.key())
            .trader_token_account(ctx.accounts.basket_collateral.key())
            .global_trader_index(trader_index.global_trader_index_keys())
            .active_trader_buffer(trader_index.active_trader_buffer_keys())
            .withdraw_queue(ctx.accounts.withdraw_queue.key())
            .amount(collateral_amount)
            .build()
            .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?,
    )
    .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?;

    let mut infos = vec![
        ctx.accounts.phoenix_program.to_account_info(),
        ctx.accounts.phoenix_log_authority.to_account_info(),
        ctx.accounts.phoenix_global_config.to_account_info(),
        ctx.accounts.basket.to_account_info(),
        ctx.accounts.basket_trader_account.to_account_info(),
        ctx.accounts.perp_asset_map.to_account_info(),
        ctx.accounts.global_vault.to_account_info(),
        ctx.accounts.basket_collateral.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
        ctx.accounts.withdraw_queue.to_account_info(),
    ];
    infos.extend(trader_index.all().cloned());
    invoke_phoenix_ix(withdraw_ix, &infos, &[seeds])?;

    ctx.accounts.basket_collateral.reload()?;
    let collateral_released = ctx
        .accounts
        .basket_collateral
        .amount
        .checked_sub(collateral_before)
        .ok_or(EquinoxError::MathOverflow)?;

    // 2. Pay out everything the basket holds, released now or earlier.
    let accounts = &mut ctx.accounts;
    let basket_info = accounts.basket.to_account_info();
    let ember_state = accounts.ember_state.to_account_info();
    let ember_vault = accounts.ember_vault.to_account_info();
    let ember_program = accounts.ember_program.to_account_info();
    let payout = pay_out_to_owner(
        PayoutAccounts {
            basket: &basket_info,
            basket_collateral: &mut accounts.basket_collateral,
            basket_usdc: &mut accounts.basket_usdc,
            owner_usdc: &mut accounts.owner_usdc,
            usdc_mint: &accounts.usdc_mint,
            collateral_mint: &accounts.collateral_mint,
            ember_state: &ember_state,
            ember_vault: &ember_vault,
            ember_program: &ember_program,
            token_program: &accounts.token_program,
        },
        &[seeds],
    )?;

    emit!(BasketWithdrawn {
        owner: owner_key,
        basket: basket_key,
        basket_id,
        collateral_requested: collateral_amount,
        collateral_released,
        usdc_amount: payout.usdc_paid,
    });
    Ok(())
}
