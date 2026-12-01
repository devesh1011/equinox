use anchor_lang::prelude::*;

/// Seed prefix for a basket PDA: `["basket", owner, basket_id (u64 LE)]`.
/// The basket PDA is the Phoenix trader authority for that basket.
#[constant]
pub const BASKET_SEED: &[u8] = b"basket";

/// Maximum number of legs in one basket open or close.
#[constant]
pub const MAX_LEGS: u8 = 6;

/// Seed prefix Phoenix uses for trader accounts:
/// `["trader", authority, [pda_index, subaccount_index]]`.
pub const PHOENIX_TRADER_SEED: &[u8] = b"trader";

/// Each basket uses Phoenix portfolio 0, cross-margin subaccount 0.
pub const PHOENIX_TRADER_PDA_INDEX: u8 = 0;
pub const PHOENIX_TRADER_SUBACCOUNT_INDEX: u8 = 0;

/// Tags mixed into Phoenix client order ids so fills can be traced to an
/// Equinox action: `basket_id << 16 | action << 8 | leg_index`.
pub const CLIENT_ORDER_ACTION_OPEN: u128 = 1;
pub const CLIENT_ORDER_ACTION_CLOSE: u128 = 2;

/// Seed of the program config PDA: `["config"]`.
#[constant]
pub const CONFIG_SEED: &[u8] = b"config";
