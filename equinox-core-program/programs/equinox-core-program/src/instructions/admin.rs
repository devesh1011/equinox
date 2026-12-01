//! Program config: who the admin is and whether new risk is paused.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::bpf_loader_upgradeable;

use crate::constants::CONFIG_SEED;
use crate::error::EquinoxError;
use crate::events::{AdminTransferProposed, AdminTransferred, ConfigInitialized, PauseSet};
use crate::state::Config;

/// Create the config. Only the program's upgrade authority can do this, so
/// nobody can front-run the deploy and take the admin role.
#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, Config>,

    /// CHECK: This program's ProgramData account, bound by its address (the
    /// upgradeable loader derives it from the program id). Its owner and its
    /// upgrade authority are checked in the handler.
    #[account(seeds = [crate::ID.as_ref()], bump, seeds::program = bpf_loader_upgradeable::ID)]
    pub program_data: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_config(ctx: Context<InitializeConfig>, admin: Pubkey) -> Result<()> {
    require!(
        upgrade_authority(&ctx.accounts.program_data)? == Some(ctx.accounts.authority.key()),
        EquinoxError::NotUpgradeAuthority
    );
    ctx.accounts.config.set_inner(Config {
        admin,
        pending_admin: None,
        paused: false,
        bump: ctx.bumps.config,
    });
    emit!(ConfigInitialized { admin });
    Ok(())
}

/// Bincode layout of the upgradeable loader's ProgramData header:
/// `u32` enum tag (3), `slot: u64`, `Option<Pubkey>` upgrade authority.
const PROGRAM_DATA_TAG: [u8; 4] = [3, 0, 0, 0];
const PROGRAM_DATA_AUTHORITY_OFFSET: usize = 12;
const PROGRAM_DATA_HEADER_LEN: usize = PROGRAM_DATA_AUTHORITY_OFFSET + 1 + 32;

/// Read the upgrade authority from a ProgramData account. Parsed by hand
/// because Anchor's `ProgramData` type pulls bincode into the binary, which
/// adds about 120 KB and the deploy rent that goes with it.
fn upgrade_authority(program_data: &AccountInfo) -> Result<Option<Pubkey>> {
    require_keys_eq!(
        *program_data.owner,
        bpf_loader_upgradeable::ID,
        ErrorCode::AccountNotProgramData
    );
    let data = program_data.try_borrow_data()?;
    require!(
        data.len() >= PROGRAM_DATA_HEADER_LEN && data[..4] == PROGRAM_DATA_TAG,
        ErrorCode::AccountNotProgramData
    );
    Ok(match data[PROGRAM_DATA_AUTHORITY_OFFSET] {
        0 => None,
        1 => Some(Pubkey::new_from_array(
            data[PROGRAM_DATA_AUTHORITY_OFFSET + 1..PROGRAM_DATA_HEADER_LEN]
                .try_into()
                .map_err(|_| error!(ErrorCode::AccountNotProgramData))?,
        )),
        _ => return err!(ErrorCode::AccountNotProgramData),
    })
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ EquinoxError::NotAdmin,
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
    ctx.accounts.config.paused = paused;
    emit!(PauseSet {
        admin: ctx.accounts.admin.key(),
        paused,
    });
    Ok(())
}

/// First step of handing the admin role to `new_admin` (for example a
/// multisig). The role moves only when `new_admin` signs `accept_admin`, so a
/// mistyped address cannot lock the admin out. Proposing again replaces the
/// pending admin.
pub fn handle_transfer_admin(ctx: Context<AdminOnly>, new_admin: Pubkey) -> Result<()> {
    ctx.accounts.config.pending_admin = Some(new_admin);
    emit!(AdminTransferProposed {
        admin: ctx.accounts.admin.key(),
        pending_admin: new_admin,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct AcceptAdmin<'info> {
    pub pending_admin: Signer<'info>,

    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.pending_admin == Some(pending_admin.key()) @ EquinoxError::NotPendingAdmin,
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    let previous_admin = config.admin;
    config.admin = ctx.accounts.pending_admin.key();
    config.pending_admin = None;
    emit!(AdminTransferred {
        previous_admin,
        admin: config.admin,
    });
    Ok(())
}
