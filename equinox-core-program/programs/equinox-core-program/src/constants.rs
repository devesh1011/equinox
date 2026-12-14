use anchor_lang::prelude::*;

#[constant]
pub const BASKET_SEED: &[u8] = b"basket";

#[constant]
pub const MAX_LEGS: u8 = 6;

pub const PHOENIX_TRADER_SEED: &[u8] = b"trader";

pub const PHOENIX_TRADER_PDA_INDEX: u8 = 0;
pub const PHOENIX_TRADER_SUBACCOUNT_INDEX: u8 = 0;

pub const CLIENT_ORDER_ACTION_OPEN: u128 = 1;
pub const CLIENT_ORDER_ACTION_CLOSE: u128 = 2;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";
