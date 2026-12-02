//! Writes the instructions this harness builds, and the inputs behind them, to
//! `equinox/client/test/fixtures/rust-instructions.json`. The TypeScript client's
//! tests build the same instructions from those inputs and require them to match
//! byte for byte. The harness instructions are the ones `basket.rs` and
//! `admin.rs` run against Phoenix in LiteSVM, so a match means the TypeScript
//! builders produce instructions that work.

mod common;

use std::path::PathBuf;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use common::*;
use equinox_core_program::LegSide;
use phoenix_rise_litesvm_test::{parse_pubkey, FixtureMarket};
use serde_json::{json, Value};

const BASKET_ID: u64 = 7;
const DEPOSIT_USDC: u64 = 25 * USDC;
const WITHDRAW_COLLATERAL: u64 = 10 * USDC;

fn ix_json(ix: &Instruction) -> Value {
    json!({
        "programId": ix.program_id.to_string(),
        "accounts": ix.accounts.iter().map(|m| json!({
            "address": m.pubkey.to_string(),
            "signer": m.is_signer,
            "writable": m.is_writable,
        })).collect::<Vec<_>>(),
        "data": ix.data.iter().map(|b| format!("{b:02x}")).collect::<String>(),
    })
}

fn market_json(market: &FixtureMarket) -> Value {
    json!({
        "symbol": market.symbol,
        "orderbook": market.orderbook,
        "spline": market.spline,
        "tickSize": market.tick_size_in_quote_lots_per_base_lot.to_string(),
        "baseLotsDecimals": market.base_lot_decimals,
    })
}

fn keys(list: &[String]) -> Vec<String> {
    list.iter()
        .map(|k| parse_pubkey(k).unwrap().to_string())
        .collect()
}

#[test]
fn write_client_parity_fixture() {
    let mut env = setup();
    let basket = create_basket(&mut env, BASKET_ID);
    let new_admin = env.ctx.signer_pubkey(NEW_ADMIN_SEED);
    let a = env.ctx.fixture.addresses.clone();

    let open_legs = three_legs(&env);
    let close_legs = three_close_legs(&env);
    let mids = [("BTC", BTC_MID), ("ETH", ETH_MID), ("SOL", SOL_MID)];

    let fixture = json!({
        "inputs": {
            "programId": env.program_id.to_string(),
            "owner": env.owner.to_string(),
            "ownerUsdc": env.owner_usdc.to_string(),
            "admin": env.admin.to_string(),
            "newAdmin": new_admin.to_string(),
            "basketId": BASKET_ID.to_string(),
            "depositUsdc": DEPOSIT_USDC.to_string(),
            "withdrawCollateral": WITHDRAW_COLLATERAL.to_string(),
            "phoenix": {
                "usdcMint": env.ctx.fake_usdc_mint().to_string(),
                "collateralMint": env.ctx.phoenix_collateral_mint().to_string(),
                "emberState": a.ember_state,
                "emberVault": a.ember_vault,
                "globalVault": a.global_vault,
                "perpAssetMap": a.perp_asset_map,
                "withdrawQueue": a.withdraw_queue,
                "globalTraderIndex": keys(&a.global_trader_index),
                "activeTraderBuffer": keys(&a.active_trader_buffer),
            },
            "openLegs": open_legs.iter().map(|(m, leg)| json!({
                "market": market_json(m),
                "side": if leg.side == LegSide::Long { "long" } else { "short" },
                "numBaseLots": leg.num_base_lots.to_string(),
                "limitPriceInTicks": leg.limit_price_in_ticks.to_string(),
            })).collect::<Vec<_>>(),
            "closeLegs": close_legs.iter().map(|(m, leg)| json!({
                "market": market_json(m),
                "limitPriceInTicks": leg.limit_price_in_ticks.to_string(),
            })).collect::<Vec<_>>(),
            // Price -> ticks conversions from the harness, for the sizing tests.
            "ticks": mids.iter().flat_map(|(symbol, mid)| {
                let market = env.ctx.market(symbol);
                [0.98, 1.0, 1.02].map(|f| json!({
                    "market": market_json(&market),
                    "priceUsd": mid * f,
                    "ticks": ticks(&env, &market, mid * f).to_string(),
                }))
            }).collect::<Vec<_>>(),
        },
        "derived": {
            "basket": basket.pda.to_string(),
            "basketTraderAccount": basket.trader_account.to_string(),
            "basketCollateral": basket.collateral.to_string(),
            "basketUsdc": basket.usdc.to_string(),
            "ownerCollateral": basket.owner_collateral.to_string(),
            "config": config_pda(&env.program_id).to_string(),
            "programData": program_data_address(&env.program_id).to_string(),
        },
        "instructions": {
            "deposit": ix_json(&deposit_ix(&env, &basket, DEPOSIT_USDC)),
            "open": ix_json(&open_ix(&env, &basket, &open_legs)),
            "close": ix_json(&close_ix(&env, &basket, &close_legs)),
            "withdraw": ix_json(&withdraw_ix(&env, &basket, WITHDRAW_COLLATERAL)),
            "claim": ix_json(&claim_ix(&env, &basket)),
            "closeBasket": ix_json(&close_basket_ix(&env, &basket)),
            "initializeConfig": ix_json(&initialize_config_ix(&env, env.admin, env.admin)),
            "setPaused": ix_json(&set_paused_ix(&env, env.admin, true)),
            "transferAdmin": ix_json(&transfer_admin_ix(&env, env.admin, new_admin)),
            "acceptAdmin": ix_json(&accept_admin_ix(&env, new_admin)),
        },
    });

    // The basket must be derivable from the inputs alone.
    assert_eq!(
        basket.pda,
        basket_pda(&env.program_id, &env.owner, BASKET_ID)
    );
    let _: Pubkey = basket.trader_account;

    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../client/test/fixtures/rust-instructions.json");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(
        &path,
        serde_json::to_string_pretty(&fixture).unwrap() + "\n",
    )
    .unwrap();
}
