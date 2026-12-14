pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod phoenix;
pub mod state;
pub mod types;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;
pub use types::*;

declare_id!("5LYw7CDXGF8kcveNL3hCvpdLjZmAUaoRQB6VTrCJRJQ5");

#[program]
pub mod equinox_core_program {
    use super::*;

    pub fn deposit<'info>(
        ctx: Context<'info, Deposit<'info>>,
        basket_id: u64,
        usdc_amount: u64,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::deposit::handle_deposit(ctx, basket_id, usdc_amount, trader_index_counts)
    }

    pub fn open<'info>(
        ctx: Context<'info, Open<'info>>,
        basket_id: u64,
        legs: Vec<OpenLeg>,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::open::handle_open(ctx, basket_id, legs, trader_index_counts)
    }

    pub fn close<'info>(
        ctx: Context<'info, Close<'info>>,
        basket_id: u64,
        legs: Vec<CloseLeg>,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::close::handle_close(ctx, basket_id, legs, trader_index_counts)
    }

    pub fn claim<'info>(ctx: Context<'info, Claim<'info>>, basket_id: u64) -> Result<()> {
        instructions::claim::handle_claim(ctx, basket_id)
    }

    pub fn withdraw<'info>(
        ctx: Context<'info, Withdraw<'info>>,
        basket_id: u64,
        collateral_amount: u64,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::withdraw::handle_withdraw(
            ctx,
            basket_id,
            collateral_amount,
            trader_index_counts,
        )
    }

    pub fn close_basket(ctx: Context<CloseBasket>, basket_id: u64) -> Result<()> {
        instructions::close_basket::handle_close_basket(ctx, basket_id)
    }

    pub fn initialize_config(ctx: Context<InitializeConfig>, admin: Pubkey) -> Result<()> {
        instructions::admin::handle_initialize_config(ctx, admin)
    }

    pub fn set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
        instructions::admin::handle_set_paused(ctx, paused)
    }

    pub fn transfer_admin(ctx: Context<AdminOnly>, new_admin: Pubkey) -> Result<()> {
        instructions::admin::handle_transfer_admin(ctx, new_admin)
    }

    pub fn accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
        instructions::admin::handle_accept_admin(ctx)
    }
}
