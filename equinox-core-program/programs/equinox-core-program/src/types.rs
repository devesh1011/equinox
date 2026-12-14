use anchor_lang::prelude::*;
use phoenix_rise::ix::types::Side;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum LegSide {
    Long,
    Short,
}

impl LegSide {
    pub fn open_side(self) -> Side {
        match self {
            LegSide::Long => Side::Bid,
            LegSide::Short => Side::Ask,
        }
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct OpenLeg {
    pub side: LegSide,
    pub num_base_lots: u64,
    pub limit_price_in_ticks: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CloseLeg {
    pub limit_price_in_ticks: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct TraderIndexCounts {
    pub global_trader_index: u8,
    pub active_trader_buffer: u8,
}
