use anchor_lang::prelude::*;
use anchor_spl::token::{close_account, CloseAccount, Mint, Token, TokenAccount};

use crate::constants::BASKET_SEED;
use crate::error::EquinoxError;
use crate::events::BasketAccountsClosed;

/// Close the basket's two token accounts and return their rent to the owner.
/// Both must be empty: run `claim` (or `withdraw`) first. Nothing else is
/// touched; the basket's Phoenix trader account stays registered, and the
/// token accounts can be created again to use the basket later.
#[derive(Accounts)]
#[instruction(basket_id: u64)]
pub struct CloseBasket<'info> {
    /// Receives the rent.
    #[account(mut)]
    pub owner: Signer<'info>,

    /// CHECK: The basket PDA, bound to `owner` and `basket_id` by seeds. It
    /// owns the token accounts and signs their closing.
    #[account(seeds = [BASKET_SEED, owner.key().as_ref(), &basket_id.to_le_bytes()], bump)]
    pub basket: UncheckedAccount<'info>,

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

    pub collateral_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_close_basket(ctx: Context<CloseBasket>, basket_id: u64) -> Result<()> {
    let accounts = &ctx.accounts;
    require!(
        accounts.basket_collateral.amount == 0 && accounts.basket_usdc.amount == 0,
        EquinoxError::BasketNotEmpty
    );

    let owner_key = accounts.owner.key();
    let id_bytes = basket_id.to_le_bytes();
    let bump = [ctx.bumps.basket];
    let seeds: &[&[u8]] = &[BASKET_SEED, owner_key.as_ref(), &id_bytes, &bump];

    let lamports_before = accounts.owner.lamports();
    for token_account in [&accounts.basket_collateral, &accounts.basket_usdc] {
        close_account(CpiContext::new_with_signer(
            accounts.token_program.key(),
            CloseAccount {
                account: token_account.to_account_info(),
                destination: accounts.owner.to_account_info(),
                authority: accounts.basket.to_account_info(),
            },
            &[seeds],
        ))?;
    }
    let lamports_returned = accounts
        .owner
        .lamports()
        .checked_sub(lamports_before)
        .ok_or(EquinoxError::MathOverflow)?;

    emit!(BasketAccountsClosed {
        owner: owner_key,
        basket: accounts.basket.key(),
        basket_id,
        lamports_returned,
    });
    Ok(())
}
