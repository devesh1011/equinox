use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::BASKET_SEED;
use crate::error::EquinoxError;
use crate::events::BasketClaimed;
use crate::instructions::payout::{pay_out_to_owner, PayoutAccounts};
use crate::phoenix::EMBER_PROGRAM_ID;

/// Pay out to the owner whatever the basket holds in its own token accounts,
/// without touching Phoenix: collateral from a Phoenix withdrawal that was
/// queued and settled later, or tokens sent to the basket directly. Fails if
/// there is nothing to pay out.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct Claim<'info> {
    pub owner: Signer<'info>,

    /// CHECK: The basket PDA, bound to `owner` and `basket_id` by seeds. It
    /// signs the unwrap and the transfer.
    #[account(seeds = [BASKET_SEED, owner.key().as_ref(), &basket_id.to_le_bytes()], bump)]
    pub basket: UncheckedAccount<'info>,

    /// USDC destination. Must belong to the owner.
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

    /// CHECK: Ember program, checked by address.
    #[account(address = EMBER_PROGRAM_ID)]
    pub ember_program: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_claim<'info>(mut ctx: Context<'info, Claim<'info>>, basket_id: u64) -> Result<()> {
    require!(
        ctx.accounts.basket_collateral.amount > 0 || ctx.accounts.basket_usdc.amount > 0,
        EquinoxError::NothingToClaim
    );

    let owner_key = ctx.accounts.owner.key();
    let basket_key = ctx.accounts.basket.key();
    let id_bytes = basket_id.to_le_bytes();
    let bump = [ctx.bumps.basket];
    let seeds: &[&[u8]] = &[BASKET_SEED, owner_key.as_ref(), &id_bytes, &bump];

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

    emit!(BasketClaimed {
        owner: owner_key,
        basket: basket_key,
        basket_id,
        collateral_unwrapped: payout.collateral_unwrapped,
        usdc_amount: payout.usdc_paid,
    });
    Ok(())
}
