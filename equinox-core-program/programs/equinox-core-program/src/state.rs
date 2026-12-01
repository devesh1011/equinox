use anchor_lang::prelude::*;

/// Program-wide settings, one account at `["config"]`.
///
/// The admin can only pause and unpause new risk (`deposit` and `open`). The
/// admin cannot move, freeze or redirect funds: `close`, `withdraw`, `claim`
/// and `close_basket` work whether or not the program is paused, so owners can
/// always exit.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Set by `transfer_admin`; becomes `admin` when it signs `accept_admin`.
    pub pending_admin: Option<Pubkey>,
    pub paused: bool,
    pub bump: u8,
}
