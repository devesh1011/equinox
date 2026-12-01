use anchor_lang::prelude::*;
use phoenix_rise::ix::types::Side;

/// Direction of a basket leg.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum LegSide {
    Long,
    Short,
}

impl LegSide {
    /// The Phoenix order side that opens this leg.
    pub fn open_side(self) -> Side {
        match self {
            LegSide::Long => Side::Bid,
            LegSide::Short => Side::Ask,
        }
    }
}

/// One leg of a basket open. Sizing (notional x weight / price, rounded to the
/// market's lot size) is done by the client; the program enforces the full
/// fill and the worst acceptable price.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct OpenLeg {
    pub side: LegSide,
    /// Exact size to fill, in the market's base lots. The leg must fill in full.
    pub num_base_lots: u64,
    /// Worst acceptable price in ticks: the maximum for a long, the minimum
    /// for a short.
    pub limit_price_in_ticks: u64,
}

/// One leg of a basket close. The side and size are read on-chain from the
/// basket's Phoenix position; the client only supplies the worst price.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CloseLeg {
    /// Worst acceptable price in ticks: the minimum when selling a long, the
    /// maximum when buying back a short.
    pub limit_price_in_ticks: u64,
}

/// Number of Phoenix global trader index and active trader buffer accounts
/// at the start of `remaining_accounts`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct TraderIndexCounts {
    pub global_trader_index: u8,
    pub active_trader_buffer: u8,
}
