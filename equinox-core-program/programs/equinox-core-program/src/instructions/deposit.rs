use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};
use phoenix_rise::ix::deposit_funds::{create_deposit_funds_ix, DepositFundsParams};
use phoenix_rise::ix::ember_deposit::{create_ember_deposit_ix, EmberDepositParams};

use crate::constants::{BASKET_SEED, CONFIG_SEED};
use crate::error::EquinoxError;
use crate::events::BasketDeposited;
use crate::phoenix::{
    invoke_phoenix_ix, require_basket_trader_account, split_remaining_accounts, EMBER_PROGRAM_ID,
    PHOENIX_GLOBAL_CONFIGURATION, PHOENIX_LOG_AUTHORITY, PHOENIX_PROGRAM_ID,
};
use crate::state::Config;
use crate::types::TraderIndexCounts;

/// Move the owner's USDC into the basket's Phoenix margin account, in one
/// instruction:
/// 1. Ember wraps the owner's USDC into Phoenix collateral in the owner's own
///    collateral token account (Ember only mints to an account owned by the
///    signer).
/// 2. The owner transfers exactly what Ember minted to the basket's
///    collateral token account.
/// 3. The basket PDA deposits that amount into its Phoenix trader account.
///
/// Remaining accounts: `[global_trader_index.., active_trader_buffer..]`.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct Deposit<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ EquinoxError::ProgramPaused)]
    pub config: Account<'info, Config>,

    /// CHECK: The basket PDA. Holds no data; it is the Phoenix trader
    /// authority for this basket. Bound to `owner` and `basket_id` by seeds.
    #[account(seeds = [BASKET_SEED, owner.key().as_ref(), &basket_id.to_le_bytes()], bump)]
    pub basket: UncheckedAccount<'info>,

    /// CHECK: Checked in the handler to be the Phoenix trader account derived
    /// from `basket`. Phoenix validates and updates its contents.
    #[account(mut)]
    pub basket_trader_account: UncheckedAccount<'info>,

    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_usdc: Account<'info, TokenAccount>,

    /// The owner's Phoenix collateral account, where Ember mints.
    #[account(
        mut,
        associated_token::mint = collateral_mint,
        associated_token::authority = owner,
        associated_token::token_program = token_program,
    )]
    pub owner_collateral: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = collateral_mint,
        associated_token::authority = basket,
        associated_token::token_program = token_program,
    )]
    pub basket_collateral: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// Phoenix collateral mint. Ember mints into it, so it is writable.
    #[account(mut)]
    pub collateral_mint: Account<'info, Mint>,

    /// CHECK: Ember state PDA. Its address is derived by the Rise SDK
    /// builder, and Ember validates it.
    pub ember_state: UncheckedAccount<'info>,

    /// CHECK: Ember vault PDA. Its address is derived by the Rise SDK
    /// builder, and Ember validates it.
    #[account(mut)]
    pub ember_vault: UncheckedAccount<'info>,

    /// CHECK: Phoenix global vault for the collateral mint. Phoenix validates it.
    #[account(mut)]
    pub global_vault: UncheckedAccount<'info>,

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

pub fn handle_deposit<'info>(
    ctx: Context<'info, Deposit<'info>>,
    basket_id: u64,
    usdc_amount: u64,
    trader_index_counts: TraderIndexCounts,
) -> Result<()> {
    require!(usdc_amount > 0, EquinoxError::ZeroAmount);

    let basket_key = ctx.accounts.basket.key();
    require_basket_trader_account(&basket_key, &ctx.accounts.basket_trader_account.key())?;
    let (trader_index, _) =
        split_remaining_accounts(ctx.remaining_accounts, trader_index_counts, 0, 0)?;

    // 1. Ember: owner's USDC -> Phoenix collateral in the owner's collateral account.
    let minted_before = ctx.accounts.owner_collateral.amount;
    let ember_ix = create_ember_deposit_ix(
        EmberDepositParams::builder()
            .trader(ctx.accounts.owner.key())
            .usdc_mint(ctx.accounts.usdc_mint.key())
            .canonical_mint(ctx.accounts.collateral_mint.key())
            .trader_usdc_account(ctx.accounts.owner_usdc.key())
            .trader_phoenix_account(ctx.accounts.owner_collateral.key())
            .amount(usdc_amount)
            .build()
            .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?,
    )
    .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?;
    invoke_phoenix_ix(
        ember_ix,
        &[
            ctx.accounts.ember_program.to_account_info(),
            ctx.accounts.owner.to_account_info(),
            ctx.accounts.ember_state.to_account_info(),
            ctx.accounts.usdc_mint.to_account_info(),
            ctx.accounts.collateral_mint.to_account_info(),
            ctx.accounts.owner_usdc.to_account_info(),
            ctx.accounts.owner_collateral.to_account_info(),
            ctx.accounts.ember_vault.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
        ],
        &[],
    )?;
    ctx.accounts.owner_collateral.reload()?;
    let collateral_amount = ctx
        .accounts
        .owner_collateral
        .amount
        .checked_sub(minted_before)
        .ok_or(EquinoxError::MathOverflow)?;
    require!(collateral_amount > 0, EquinoxError::NoCollateralReceived);

    // 2. Owner -> basket: exactly what Ember minted.
    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.owner_collateral.to_account_info(),
                mint: ctx.accounts.collateral_mint.to_account_info(),
                to: ctx.accounts.basket_collateral.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        collateral_amount,
        ctx.accounts.collateral_mint.decimals,
    )?;

    // 3. Phoenix: the basket PDA deposits that amount.
    let deposit_ix = create_deposit_funds_ix(
        DepositFundsParams::builder()
            .trader(basket_key)
            .trader_account(ctx.accounts.basket_trader_account.key())
            .canonical_mint(ctx.accounts.collateral_mint.key())
            .global_vault(ctx.accounts.global_vault.key())
            .trader_token_account(ctx.accounts.basket_collateral.key())
            .global_trader_index(trader_index.global_trader_index_keys())
            .active_trader_buffer(trader_index.active_trader_buffer_keys())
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
        ctx.accounts.basket_collateral.to_account_info(),
        ctx.accounts.basket_trader_account.to_account_info(),
        ctx.accounts.global_vault.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
    ];
    infos.extend(trader_index.all().cloned());

    let owner_key = ctx.accounts.owner.key();
    let id_bytes = basket_id.to_le_bytes();
    let bump = [ctx.bumps.basket];
    let seeds: &[&[u8]] = &[BASKET_SEED, owner_key.as_ref(), &id_bytes, &bump];
    invoke_phoenix_ix(deposit_ix, &infos, &[seeds])?;

    emit!(BasketDeposited {
        owner: owner_key,
        basket: basket_key,
        basket_id,
        usdc_amount,
        collateral_amount,
    });
    Ok(())
}
