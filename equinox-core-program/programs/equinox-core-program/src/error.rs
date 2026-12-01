use anchor_lang::prelude::*;

#[error_code]
pub enum EquinoxError {
    #[msg("A basket must have between 1 and 6 legs")]
    InvalidLegCount,
    #[msg("Each leg must have a non-zero size")]
    ZeroLegSize,
    #[msg("Each leg must have a non-zero price limit")]
    ZeroPriceLimit,
    #[msg("A market appears more than once in the same basket action")]
    DuplicateMarket,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg(
        "Phoenix global trader index and active trader buffer must each have at least one account"
    )]
    MissingTraderIndexAccounts,
    #[msg("The number of remaining accounts does not match the trader index counts and legs")]
    RemainingAccountsMismatch,
    #[msg("Trader account is not the Phoenix trader account of this basket")]
    InvalidTraderAccount,
    #[msg("Orderbook account is not owned by the Phoenix program")]
    InvalidOrderbookOwner,
    #[msg("Orderbook account data is not a Phoenix orderbook")]
    InvalidOrderbookData,
    #[msg("Hawkeye returned no data, or data from an unexpected program")]
    MissingHawkeyeReturnData,
    #[msg("Hawkeye return data could not be decoded")]
    InvalidHawkeyeReturnData,
    #[msg("Hawkeye reported a different asset than the one requested")]
    HawkeyeAssetMismatch,
    #[msg("The basket still has open positions after close")]
    PositionsRemainAfterClose,
    #[msg("Ember did not credit any collateral to the basket")]
    NoCollateralReceived,
    #[msg("The basket holds nothing to claim")]
    NothingToClaim,
    #[msg("Ember did not return any USDC to the owner")]
    NoUsdcReturned,
    #[msg("Deposits and new positions are paused")]
    ProgramPaused,
    #[msg("Only the program's upgrade authority can initialize the config")]
    NotUpgradeAuthority,
    #[msg("Only the admin can do this")]
    NotAdmin,
    #[msg("Only the pending admin can accept the admin role")]
    NotPendingAdmin,
    #[msg("The basket's token accounts still hold funds; claim them first")]
    BasketNotEmpty,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Failed to build a Phoenix instruction")]
    PhoenixInstructionBuild,
}
