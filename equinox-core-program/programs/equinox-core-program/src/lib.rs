//! Equinox: atomic multi-leg perp baskets on Phoenix.
//!
//! Each basket is a PDA (`["basket", owner, basket_id]`) that acts as the
//! authority of its own Phoenix trader account, so every basket has its own
//! cross-margin account, collateral and liquidation boundary. Only the owner
//! can act on a basket, and only the owner can receive its funds.
//!
//! The basket's Phoenix trader account is registered off-chain through
//! Phoenix's onboarding API, with the basket PDA as authority, before the first
//! deposit.
//!
//! A config account (`["config"]`) holds an admin who can pause `deposit` and
//! `open`. Pausing never blocks `close`, `withdraw`, `claim` or
//! `close_basket`, and the admin has no access to basket funds.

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

    /// Wrap the owner's USDC through Ember and deposit it into the basket's
    /// Phoenix margin account.
    pub fn deposit<'info>(
        ctx: Context<'info, Deposit<'info>>,
        basket_id: u64,
        usdc_amount: u64,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::deposit::handle_deposit(ctx, basket_id, usdc_amount, trader_index_counts)
    }

    /// Open every leg of the basket in one instruction, all or nothing.
    pub fn open<'info>(
        ctx: Context<'info, Open<'info>>,
        basket_id: u64,
        legs: Vec<OpenLeg>,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::open::handle_open(ctx, basket_id, legs, trader_index_counts)
    }

    /// Close every position in the basket in one instruction, all or nothing.
    pub fn close<'info>(
        ctx: Context<'info, Close<'info>>,
        basket_id: u64,
        legs: Vec<CloseLeg>,
        trader_index_counts: TraderIndexCounts,
    ) -> Result<()> {
        instructions::close::handle_close(ctx, basket_id, legs, trader_index_counts)
    }

    /// Pay out to the owner whatever the basket holds in its own token
    /// accounts, such as a Phoenix withdrawal that was queued and settled later.
    pub fn claim<'info>(ctx: Context<'info, Claim<'info>>, basket_id: u64) -> Result<()> {
        instructions::claim::handle_claim(ctx, basket_id)
    }

    /// Withdraw free collateral from the basket and return it to the owner as
    /// USDC. If Phoenix queues the withdrawal, the instruction still succeeds
    /// and the owner collects the funds later with `claim`.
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

    /// Close the basket's empty token accounts and return their rent to the
    /// owner.
    pub fn close_basket(ctx: Context<CloseBasket>, basket_id: u64) -> Result<()> {
        instructions::close_basket::handle_close_basket(ctx, basket_id)
    }

    /// Create the program config. Only the upgrade authority can call this.
    pub fn initialize_config(ctx: Context<InitializeConfig>, admin: Pubkey) -> Result<()> {
        instructions::admin::handle_initialize_config(ctx, admin)
    }

    /// Pause or unpause `deposit` and `open`. Admin only.
    pub fn set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
        instructions::admin::handle_set_paused(ctx, paused)
    }

    /// Propose a new admin. Admin only; takes effect on `accept_admin`.
    pub fn transfer_admin(ctx: Context<AdminOnly>, new_admin: Pubkey) -> Result<()> {
        instructions::admin::handle_transfer_admin(ctx, new_admin)
    }

    /// Accept the admin role. Signed by the proposed admin.
    pub fn accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
        instructions::admin::handle_accept_admin(ctx)
    }
}
