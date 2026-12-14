use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};
use phoenix_rise::ix::ember_withdraw::{create_ember_withdraw_ix, EmberWithdrawParams};

use crate::error::EquinoxError;
use crate::phoenix::invoke_phoenix_ix;

pub struct PayoutAccounts<'a, 'info> {
    pub basket: &'a AccountInfo<'info>,
    pub basket_collateral: &'a mut Account<'info, TokenAccount>,
    pub basket_usdc: &'a mut Account<'info, TokenAccount>,
    pub owner_usdc: &'a mut Account<'info, TokenAccount>,
    pub usdc_mint: &'a Account<'info, Mint>,
    pub collateral_mint: &'a Account<'info, Mint>,
    pub ember_state: &'a AccountInfo<'info>,
    pub ember_vault: &'a AccountInfo<'info>,
    pub ember_program: &'a AccountInfo<'info>,
    pub token_program: &'a Program<'info, Token>,
}

pub struct Payout {
    pub collateral_unwrapped: u64,
    pub usdc_paid: u64,
}

pub fn pay_out_to_owner(
    accounts: PayoutAccounts<'_, '_>,
    signer_seeds: &[&[&[u8]]],
) -> Result<Payout> {
    let basket_key = accounts.basket.key();

    let collateral_unwrapped = accounts.basket_collateral.amount;
    if collateral_unwrapped > 0 {
        let usdc_before = accounts.basket_usdc.amount;
        let unwrap_ix = create_ember_withdraw_ix(
            EmberWithdrawParams::builder()
                .trader(basket_key)
                .usdc_mint(accounts.usdc_mint.key())
                .canonical_mint(accounts.collateral_mint.key())
                .trader_usdc_account(accounts.basket_usdc.key())
                .trader_phoenix_account(accounts.basket_collateral.key())
                .amount(Some(collateral_unwrapped))
                .build()
                .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?,
        )
        .map_err(|_| error!(EquinoxError::PhoenixInstructionBuild))?;
        invoke_phoenix_ix(
            unwrap_ix,
            &[
                accounts.ember_program.clone(),
                accounts.basket.clone(),
                accounts.ember_state.clone(),
                accounts.usdc_mint.to_account_info(),
                accounts.collateral_mint.to_account_info(),
                accounts.basket_usdc.to_account_info(),
                accounts.basket_collateral.to_account_info(),
                accounts.ember_vault.clone(),
                accounts.token_program.to_account_info(),
            ],
            signer_seeds,
        )?;
        accounts.basket_collateral.reload()?;
        accounts.basket_usdc.reload()?;
        let returned = accounts
            .basket_usdc
            .amount
            .checked_sub(usdc_before)
            .ok_or(EquinoxError::MathOverflow)?;
        require!(returned > 0, EquinoxError::NoUsdcReturned);
    }

    let usdc_paid = accounts.basket_usdc.amount;
    if usdc_paid > 0 {
        transfer_checked(
            CpiContext::new_with_signer(
                accounts.token_program.key(),
                TransferChecked {
                    from: accounts.basket_usdc.to_account_info(),
                    mint: accounts.usdc_mint.to_account_info(),
                    to: accounts.owner_usdc.to_account_info(),
                    authority: accounts.basket.clone(),
                },
                signer_seeds,
            ),
            usdc_paid,
            accounts.usdc_mint.decimals,
        )?;
        accounts.basket_usdc.reload()?;
        accounts.owner_usdc.reload()?;
    }

    Ok(Payout {
        collateral_unwrapped,
        usdc_paid,
    })
}
