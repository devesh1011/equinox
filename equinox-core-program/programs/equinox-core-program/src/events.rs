use anchor_lang::prelude::*;

use crate::types::LegSide;

#[event]
pub struct BasketDeposited {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    /// USDC taken from the owner, in USDC base units.
    pub usdc_amount: u64,
    /// Phoenix collateral credited to the basket's trader account.
    pub collateral_amount: u64,
}

#[event]
pub struct LegFilled {
    pub basket: Pubkey,
    pub asset_id: u32,
    pub side: LegSide,
    pub num_base_lots: u64,
}

#[event]
pub struct BasketOpened {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    pub leg_count: u8,
}

#[event]
pub struct BasketClosed {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    pub legs_closed: u8,
}

#[event]
pub struct BasketWithdrawn {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    /// Phoenix collateral requested from the basket's trader account.
    pub collateral_requested: u64,
    /// Collateral Phoenix released in this transaction. Zero when Phoenix
    /// queued the request; it is then collected later with `claim`.
    pub collateral_released: u64,
    /// USDC paid to the owner, in USDC base units. Includes anything the
    /// basket already held.
    pub usdc_amount: u64,
}

#[event]
pub struct BasketClaimed {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    /// Phoenix collateral unwrapped from the basket's collateral account.
    pub collateral_unwrapped: u64,
    /// USDC paid to the owner, in USDC base units.
    pub usdc_amount: u64,
}

#[event]
pub struct ConfigInitialized {
    pub admin: Pubkey,
}

#[event]
pub struct PauseSet {
    pub admin: Pubkey,
    pub paused: bool,
}

#[event]
pub struct AdminTransferProposed {
    pub admin: Pubkey,
    pub pending_admin: Pubkey,
}

#[event]
pub struct AdminTransferred {
    pub previous_admin: Pubkey,
    pub admin: Pubkey,
}

#[event]
pub struct BasketAccountsClosed {
    pub owner: Pubkey,
    pub basket: Pubkey,
    pub basket_id: u64,
    /// Rent returned to the owner, in lamports.
    pub lamports_returned: u64,
}
