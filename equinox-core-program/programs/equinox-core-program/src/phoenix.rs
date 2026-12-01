//! Phoenix, Ember and Hawkeye integration.
//!
//! Instructions are built with Phoenix's own Rise SDK builders
//! (`phoenix-rise-ix`), converted to `solana_instruction::Instruction`, and
//! invoked through the Solana runtime. Program and fixed protocol addresses are
//! the production constants the SDK resolves for `target_os = "solana"`.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::{get_return_data, invoke, invoke_signed};
use phoenix_rise::accounts::discriminants::PhoenixAccount;
use phoenix_rise::accounts::orderbook::OrderbookHeader;
use phoenix_rise::ix::hawkeye::{
    create_hawkeye_view_margin_for_asset_ix, create_hawkeye_view_margin_ix, decode_hawkeye_return,
    HawkeyeTraderViewAccounts, ViewAssetReturn, ViewMarginReturn,
};
use phoenix_rise::ix::types::Instruction as PhoenixInstruction;
use phoenix_rise::ix::HAWKEYE_PROGRAM_ID;

use crate::constants::{
    PHOENIX_TRADER_PDA_INDEX, PHOENIX_TRADER_SEED, PHOENIX_TRADER_SUBACCOUNT_INDEX,
};
use crate::error::EquinoxError;
use crate::types::TraderIndexCounts;

pub use phoenix_rise::ix::constants::{
    EMBER_PROGRAM_ID, PROD_PHOENIX_GLOBAL_CONFIGURATION as PHOENIX_GLOBAL_CONFIGURATION,
    PROD_PHOENIX_LOG_AUTHORITY as PHOENIX_LOG_AUTHORITY,
    PROD_PHOENIX_PROGRAM_ID as PHOENIX_PROGRAM_ID,
};
pub use phoenix_rise::ix::HAWKEYE_PROGRAM_ID as HAWKEYE_ID;

/// Phoenix's global trader index and active trader buffer accounts, taken from
/// the front of `remaining_accounts`. Phoenix validates their contents.
pub struct TraderIndexAccounts<'a, 'info> {
    pub global_trader_index: &'a [AccountInfo<'info>],
    pub active_trader_buffer: &'a [AccountInfo<'info>],
}

impl<'a, 'info> TraderIndexAccounts<'a, 'info> {
    pub fn global_trader_index_keys(&self) -> Vec<Pubkey> {
        self.global_trader_index.iter().map(|a| a.key()).collect()
    }

    pub fn active_trader_buffer_keys(&self) -> Vec<Pubkey> {
        self.active_trader_buffer.iter().map(|a| a.key()).collect()
    }

    pub fn all(&self) -> impl Iterator<Item = &'a AccountInfo<'info>> {
        self.global_trader_index
            .iter()
            .chain(self.active_trader_buffer.iter())
    }
}

/// Split `remaining_accounts` into the trader index accounts followed by
/// exactly `legs` groups of `accounts_per_leg` accounts.
pub fn split_remaining_accounts<'a, 'info>(
    remaining: &'a [AccountInfo<'info>],
    counts: TraderIndexCounts,
    accounts_per_leg: usize,
    legs: usize,
) -> Result<(TraderIndexAccounts<'a, 'info>, &'a [AccountInfo<'info>])> {
    let gti = counts.global_trader_index as usize;
    let atb: usize = counts.active_trader_buffer as usize;
    require!(gti > 0 && atb > 0, EquinoxError::MissingTraderIndexAccounts);

    let leg_accounts = accounts_per_leg
        .checked_mul(legs)
        .ok_or(EquinoxError::MathOverflow)?;
    let expected = gti
        .checked_add(atb)
        .and_then(|n| n.checked_add(leg_accounts))
        .ok_or(EquinoxError::MathOverflow)?;
    require!(
        remaining.len() == expected,
        EquinoxError::RemainingAccountsMismatch
    );

    let (global_trader_index, rest) = remaining.split_at(gti);
    let (active_trader_buffer, leg_slice) = rest.split_at(atb);
    Ok((
        TraderIndexAccounts {
            global_trader_index,
            active_trader_buffer,
        },
        leg_slice,
    ))
}

/// Require that `trader_account` is the Phoenix trader account (portfolio 0,
/// cross subaccount 0) whose authority is `basket`.
pub fn require_basket_trader_account(basket: &Pubkey, trader_account: &Pubkey) -> Result<()> {
    let (expected, _) = Pubkey::find_program_address(
        &[
            PHOENIX_TRADER_SEED,
            basket.as_ref(),
            &[PHOENIX_TRADER_PDA_INDEX, PHOENIX_TRADER_SUBACCOUNT_INDEX],
        ],
        &PHOENIX_PROGRAM_ID,
    );
    require_keys_eq!(
        *trader_account,
        expected,
        EquinoxError::InvalidTraderAccount
    );
    Ok(())
}

/// Read the asset id of a Phoenix orderbook account.
pub fn orderbook_asset_id(orderbook: &AccountInfo) -> Result<u32> {
    require_keys_eq!(
        *orderbook.owner,
        PHOENIX_PROGRAM_ID,
        EquinoxError::InvalidOrderbookOwner
    );
    let data = orderbook.try_borrow_data()?;
    let discriminant = PhoenixAccount::Orderbook.discriminant();
    require!(
        data.len() >= core::mem::size_of::<OrderbookHeader>() && data[..8] == discriminant,
        EquinoxError::InvalidOrderbookData
    );
    let offset = core::mem::offset_of!(OrderbookHeader, asset_id);
    let bytes: [u8; 4] = data[offset..offset + 4]
        .try_into()
        .map_err(|_| error!(EquinoxError::InvalidOrderbookData))?;
    Ok(u32::from_le_bytes(bytes))
}

/// Invoke a Phoenix/Ember instruction built by the Rise SDK.
pub fn invoke_phoenix_ix(
    ix: PhoenixInstruction,
    account_infos: &[AccountInfo],
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    let ix: anchor_lang::solana_program::instruction::Instruction = ix.into();
    if signer_seeds.is_empty() {
        invoke(&ix, account_infos)?;
    } else {
        invoke_signed(&ix, account_infos, signer_seeds)?;
    }
    Ok(())
}

/// Accounts Hawkeye needs to view a trader's margin. All are read-only.
pub struct HawkeyeViewAccounts<'a, 'info> {
    pub hawkeye_program: &'a AccountInfo<'info>,
    pub phoenix_program: &'a AccountInfo<'info>,
    pub global_config: &'a AccountInfo<'info>,
    pub perp_asset_map: &'a AccountInfo<'info>,
    pub trader_account: &'a AccountInfo<'info>,
    pub trader_index: &'a TraderIndexAccounts<'a, 'info>,
}

impl<'a, 'info> HawkeyeViewAccounts<'a, 'info> {
    fn view_accounts(&self) -> HawkeyeTraderViewAccounts {
        HawkeyeTraderViewAccounts {
            phoenix_program_id: PHOENIX_PROGRAM_ID,
            global_config: self.global_config.key(),
            global_trader_index: self.trader_index.global_trader_index_keys(),
            active_trader_buffer: self.trader_index.active_trader_buffer_keys(),
            perp_asset_map: self.perp_asset_map.key(),
            trader: self.trader_account.key(),
        }
    }

    /// Account infos for Hawkeye views. Build once and pass to each view.
    pub fn account_infos(&self) -> Vec<AccountInfo<'info>> {
        let mut infos = Vec::with_capacity(
            5 + self.trader_index.global_trader_index.len()
                + self.trader_index.active_trader_buffer.len(),
        );
        infos.push(self.hawkeye_program.clone());
        infos.push(self.phoenix_program.clone());
        infos.push(self.global_config.clone());
        infos.extend(self.trader_index.all().cloned());
        infos.push(self.perp_asset_map.clone());
        infos.push(self.trader_account.clone());
        infos
    }

    /// The trader's position in one asset, as reported by Hawkeye.
    pub fn view_asset(
        &self,
        asset_id: u32,
        infos: &[AccountInfo<'info>],
    ) -> Result<ViewAssetReturn> {
        let ix = create_hawkeye_view_margin_for_asset_ix(self.view_accounts(), asset_id);
        invoke_phoenix_ix(ix, infos, &[])?;
        let view: ViewAssetReturn = read_hawkeye_return("view_margin_for_asset")?;
        require!(
            view.asset_id == asset_id,
            EquinoxError::HawkeyeAssetMismatch
        );
        Ok(view)
    }

    /// The trader's whole-account margin, as reported by Hawkeye.
    pub fn view_margin(&self, infos: &[AccountInfo<'info>]) -> Result<ViewMarginReturn> {
        let ix = create_hawkeye_view_margin_ix(self.view_accounts());
        invoke_phoenix_ix(ix, infos, &[])?;
        read_hawkeye_return("view_margin")
    }
}

fn read_hawkeye_return<T: bytemuck::Pod + Copy>(kind: &'static str) -> Result<T> {
    let (program_id, data) =
        get_return_data().ok_or(error!(EquinoxError::MissingHawkeyeReturnData))?;
    require_keys_eq!(
        program_id,
        HAWKEYE_PROGRAM_ID,
        EquinoxError::MissingHawkeyeReturnData
    );
    decode_hawkeye_return::<T>(&data, kind)
        .map_err(|_| error!(EquinoxError::InvalidHawkeyeReturnData))
}
