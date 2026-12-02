//! Test harness: Equinox running against Phoenix, Ember and Hawkeye's deployed
//! mainnet program binaries inside LiteSVM, on Phoenix's localnet fixture
//! (BTC, ETH and SOL markets with order book liquidity).
#![allow(dead_code)]

use std::path::PathBuf;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
use anchor_lang::{InstructionData, ToAccountMetas};
use anchor_spl::associated_token::get_associated_token_address;
use equinox_core_program::phoenix::{
    EMBER_PROGRAM_ID, HAWKEYE_ID, PHOENIX_GLOBAL_CONFIGURATION, PHOENIX_LOG_AUTHORITY,
    PHOENIX_PROGRAM_ID,
};
use equinox_core_program::{
    CloseLeg, LegSide, OpenLeg, TraderIndexCounts, BASKET_SEED, CONFIG_SEED,
};
use litesvm::types::{FailedTransactionMetadata, TransactionMetadata};
use phoenix_rise::accounts::trader::Trader;
use phoenix_rise_litesvm_test::{
    decode_fixture_instruction, default_sdk_localnet_fixture, find_sdk_localnet_program_paths,
    parse_pubkey, parse_pubkeys, FixtureMarket, SdkLocalnetContext, SdkLocalnetProgram,
};
use solana_compute_budget_interface::ComputeBudgetInstruction;

pub const OWNER_SEED: &str = "equinox-owner";
pub const ATTACKER_SEED: &str = "equinox-attacker";
/// Upgrade authority of the Equinox program and initial config admin.
pub const ADMIN_SEED: &str = "equinox-admin";
pub const NEW_ADMIN_SEED: &str = "equinox-new-admin";
pub const USDC: u64 = 1_000_000; // 6 decimals
pub const OWNER_USDC_BALANCE: u64 = 20_000 * USDC;
pub const COMPUTE_UNIT_LIMIT: u32 = 1_400_000;
const SPL_TOKEN_PROGRAM_ID: Pubkey = anchor_spl::token::ID;
const ASSOCIATED_TOKEN_PROGRAM_ID: Pubkey = anchor_spl::associated_token::ID;
const SYSTEM_PROGRAM_ID: Pubkey = anchor_lang::solana_program::system_program::ID;
const BPF_LOADER_UPGRADEABLE_ID: Pubkey = anchor_lang::solana_program::bpf_loader_upgradeable::ID;

/// Phoenix program errors (names from the Rise SDK diagnostics catalog), as
/// they appear in transaction logs.
pub const PHX_IOC_MINIMUM_NOT_MET: &str = "custom program error: 0x6002"; // OrderIocMinimumNotMet
pub const PHX_INSUFFICIENT_COLLATERAL: &str = "custom program error: 0x5004"; // MarginInsufficientCollateral
pub const PHX_DEPOSIT_COOLDOWN: &str = "custom program error: 0x9103"; // WithdrawDepositCooldownActive

/// Phoenix's deposit-to-withdraw cooldown on the localnet fixture, in slots.
pub const DEPOSIT_COOLDOWN_SLOTS: u64 = 150;

/// Fixture mid prices in USD.
pub const BTC_MID: f64 = 100_000.0;
pub const ETH_MID: f64 = 3_500.0;
pub const SOL_MID: f64 = 150.0;

pub struct Basket {
    pub owner: Pubkey,
    pub basket_id: u64,
    pub pda: Pubkey,
    pub trader_account: Pubkey,
    pub collateral: Pubkey,
    pub usdc: Pubkey,
    pub owner_usdc: Pubkey,
    pub owner_collateral: Pubkey,
}

pub struct Env {
    pub ctx: SdkLocalnetContext,
    pub program_id: Pubkey,
    pub owner: Pubkey,
    pub owner_usdc: Pubkey,
    pub admin: Pubkey,
}

pub fn program_so_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../target/deploy/equinox_core_program.so")
}

/// Environment with the program config initialized, `ADMIN_SEED` as admin.
pub fn setup() -> Env {
    let mut env = setup_without_config();
    send_ok_as(
        initialize_config_ix(&env, env.admin, env.admin),
        ADMIN_SEED,
        "initialize config",
        &mut env,
    );
    env
}

/// Environment before the program config exists. `ADMIN_SEED` is the
/// program's upgrade authority.
pub fn setup_without_config() -> Env {
    let program_paths = find_sdk_localnet_program_paths().expect(
        "Phoenix mainnet program binaries are required; check network access to mainnet RPC",
    );
    let so = program_so_path();
    assert!(
        so.exists(),
        "build the program first: cargo build-sbf ({})",
        so.display()
    );

    let program_id = equinox_core_program::ID;
    let fixture = default_sdk_localnet_fixture().expect("fixture should deserialize");
    let mut ctx = SdkLocalnetContext::new_with_programs(
        fixture,
        program_paths,
        [SdkLocalnetProgram::new(program_id, so)],
    );
    ctx.execute_setup();
    ctx.svm.warp_to_slot(200);
    ctx.send_fixture_transaction("oracleSetPrices");
    ctx.send_fixture_transaction("splineUpdatePrices");
    ctx.send_fixture_transaction("orderbookPlaceLevels");

    let owner = ctx.add_signer(OWNER_SEED, 10_000_000_000);
    ctx.add_signer(ATTACKER_SEED, 10_000_000_000);
    ctx.add_signer(NEW_ADMIN_SEED, 10_000_000_000);
    let admin = ctx.add_signer(ADMIN_SEED, 10_000_000_000);
    set_upgrade_authority(&mut ctx, &program_id, admin);
    let owner_usdc = create_ata(OWNER_SEED, owner, ctx.fake_usdc_mint(), &mut ctx);
    ctx.mint_fake_usdc_to_token_account(owner_usdc, OWNER_USDC_BALANCE);

    Env {
        ctx,
        program_id,
        owner,
        owner_usdc,
        admin,
    }
}

pub fn program_data_address(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[program_id.as_ref()], &BPF_LOADER_UPGRADEABLE_ID).0
}

/// LiteSVM deploys programs with no upgrade authority. Write one into the
/// ProgramData header, as `solana program deploy` would: bincode
/// `ProgramData { slot: u64, upgrade_authority_address: Option<Pubkey> }`
/// after a 4-byte enum tag, so the option tag sits at byte 12.
fn set_upgrade_authority(ctx: &mut SdkLocalnetContext, program_id: &Pubkey, authority: Pubkey) {
    let address = program_data_address(program_id);
    let mut account = ctx.svm.get_account(&address).expect("program data account");
    account.data[12] = 1;
    account.data[13..45].copy_from_slice(authority.as_ref());
    ctx.svm.set_account(address, account).unwrap();
}

pub fn config_pda(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], program_id).0
}

pub fn initialize_config_ix(env: &Env, authority: Pubkey, admin: Pubkey) -> Instruction {
    Instruction {
        program_id: env.program_id,
        accounts: equinox_core_program::accounts::InitializeConfig {
            authority,
            config: config_pda(&env.program_id),
            program_data: program_data_address(&env.program_id),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: equinox_core_program::instruction::InitializeConfig { admin }.data(),
    }
}

fn admin_only_metas(env: &Env, admin: Pubkey) -> Vec<AccountMeta> {
    equinox_core_program::accounts::AdminOnly {
        admin,
        config: config_pda(&env.program_id),
    }
    .to_account_metas(None)
}

pub fn set_paused_ix(env: &Env, admin: Pubkey, paused: bool) -> Instruction {
    Instruction {
        program_id: env.program_id,
        accounts: admin_only_metas(env, admin),
        data: equinox_core_program::instruction::SetPaused { paused }.data(),
    }
}

pub fn transfer_admin_ix(env: &Env, admin: Pubkey, new_admin: Pubkey) -> Instruction {
    Instruction {
        program_id: env.program_id,
        accounts: admin_only_metas(env, admin),
        data: equinox_core_program::instruction::TransferAdmin { new_admin }.data(),
    }
}

pub fn accept_admin_ix(env: &Env, pending_admin: Pubkey) -> Instruction {
    Instruction {
        program_id: env.program_id,
        accounts: equinox_core_program::accounts::AcceptAdmin {
            pending_admin,
            config: config_pda(&env.program_id),
        }
        .to_account_metas(None),
        data: equinox_core_program::instruction::AcceptAdmin {}.data(),
    }
}

pub fn close_basket_ix(env: &Env, basket: &Basket) -> Instruction {
    Instruction {
        program_id: env.program_id,
        accounts: equinox_core_program::accounts::CloseBasket {
            owner: basket.owner,
            basket: basket.pda,
            basket_collateral: basket.collateral,
            basket_usdc: basket.usdc,
            usdc_mint: env.ctx.fake_usdc_mint(),
            collateral_mint: env.ctx.phoenix_collateral_mint(),
            token_program: SPL_TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: equinox_core_program::instruction::CloseBasket {
            basket_id: basket.basket_id,
        }
        .data(),
    }
}

pub fn lamports(env: &Env, address: &Pubkey) -> u64 {
    env.ctx.svm.get_balance(address).unwrap_or(0)
}

/// Create (idempotently) the associated token account of `owner` for `mint`.
pub fn create_ata(
    payer_seed: &str,
    owner: Pubkey,
    mint: Pubkey,
    ctx: &mut SdkLocalnetContext,
) -> Pubkey {
    let payer = ctx.signer_pubkey(payer_seed);
    let ata = get_associated_token_address(&owner, &mint);
    let ix = Instruction {
        program_id: ASSOCIATED_TOKEN_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(payer, true),
            AccountMeta::new(ata, false),
            AccountMeta::new_readonly(owner, false),
            AccountMeta::new_readonly(mint, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
            AccountMeta::new_readonly(SPL_TOKEN_PROGRAM_ID, false),
        ],
        data: vec![1], // CreateIdempotent
    };
    ctx.send_instructions(vec![ix], payer_seed, "create-ata");
    ata
}

pub fn basket_pda(program_id: &Pubkey, owner: &Pubkey, basket_id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[BASKET_SEED, owner.as_ref(), &basket_id.to_le_bytes()],
        program_id,
    )
    .0
}

pub fn phoenix_trader_account(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"trader", authority.as_ref(), &[0, 0]],
        &PHOENIX_PROGRAM_ID,
    )
    .0
}

fn fixture_ix(ctx: &SdkLocalnetContext, tx: &str, ix: &str) -> Instruction {
    let t = ctx
        .fixture
        .setup_transactions
        .iter()
        .find(|t| t.name == tx)
        .unwrap_or_else(|| panic!("missing fixture transaction {tx}"));
    let i = t
        .instructions
        .iter()
        .find(|i| i.name == ix)
        .unwrap_or_else(|| panic!("missing fixture instruction {ix}"));
    decode_fixture_instruction(i).expect("fixture instruction should decode")
}

pub fn swap_keys(mut ix: Instruction, swaps: &[(Pubkey, Pubkey)]) -> Instruction {
    for meta in ix.accounts.iter_mut() {
        for (from, to) in swaps {
            if meta.pubkey == *from {
                meta.pubkey = *to;
            }
        }
    }
    ix
}

/// Register a Phoenix trader account whose authority is the basket PDA and
/// enable its capabilities. On mainnet this is Phoenix's onboarding API; on
/// the localnet fixture it is the fixture's register + enable instructions,
/// re-targeted at the basket PDA.
pub fn create_basket(env: &mut Env, basket_id: u64) -> Basket {
    let pda = basket_pda(&env.program_id, &env.owner, basket_id);
    let trader_account = phoenix_trader_account(&pda);
    let taker0 = env.ctx.actor("taker0");
    let swaps = [
        (parse_pubkey(&taker0.pubkey).unwrap(), pda),
        (
            parse_pubkey(&taker0.trader_account).unwrap(),
            trader_account,
        ),
    ];
    let register = swap_keys(
        fixture_ix(&env.ctx, "seedTaker0Collateral", "registerTaker0Trader"),
        &swaps,
    );
    let enable = swap_keys(
        fixture_ix(
            &env.ctx,
            "seedTaker0Collateral",
            "enableTaker0TraderCapabilities",
        ),
        &swaps,
    );
    env.ctx
        .send_instructions(vec![register, enable], "payer", "register-basket-trader");

    let collateral_mint = env.ctx.phoenix_collateral_mint();
    let usdc_mint = env.ctx.fake_usdc_mint();
    let owner = env.owner;
    let collateral = create_ata(OWNER_SEED, pda, collateral_mint, &mut env.ctx);
    let usdc = create_ata(OWNER_SEED, pda, usdc_mint, &mut env.ctx);
    let owner_collateral = create_ata(OWNER_SEED, owner, collateral_mint, &mut env.ctx);
    Basket {
        owner,
        basket_id,
        pda,
        trader_account,
        collateral,
        usdc,
        owner_usdc: env.owner_usdc,
        owner_collateral,
    }
}

pub fn trader_index_counts(ctx: &SdkLocalnetContext) -> TraderIndexCounts {
    TraderIndexCounts {
        global_trader_index: ctx.fixture.addresses.global_trader_index.len() as u8,
        active_trader_buffer: ctx.fixture.addresses.active_trader_buffer.len() as u8,
    }
}

pub fn trader_index_metas(ctx: &SdkLocalnetContext) -> Vec<AccountMeta> {
    parse_pubkeys(&ctx.fixture.addresses.global_trader_index)
        .into_iter()
        .chain(parse_pubkeys(&ctx.fixture.addresses.active_trader_buffer))
        .map(|key| AccountMeta::new(key, false))
        .collect()
}

pub fn market_metas(market: &FixtureMarket) -> Vec<AccountMeta> {
    vec![
        AccountMeta::new(parse_pubkey(&market.orderbook).unwrap(), false),
        AccountMeta::new(parse_pubkey(&market.spline).unwrap(), false),
    ]
}

fn addr(s: &str) -> Pubkey {
    parse_pubkey(s).unwrap()
}

pub fn deposit_ix(env: &Env, basket: &Basket, usdc_amount: u64) -> Instruction {
    let a = &env.ctx.fixture.addresses;
    let mut accounts = equinox_core_program::accounts::Deposit {
        owner: basket.owner,
        config: config_pda(&env.program_id),
        basket: basket.pda,
        basket_trader_account: basket.trader_account,
        owner_usdc: basket.owner_usdc,
        owner_collateral: basket.owner_collateral,
        basket_collateral: basket.collateral,
        usdc_mint: env.ctx.fake_usdc_mint(),
        collateral_mint: env.ctx.phoenix_collateral_mint(),
        ember_state: addr(&a.ember_state),
        ember_vault: addr(&a.ember_vault),
        global_vault: addr(&a.global_vault),
        phoenix_log_authority: PHOENIX_LOG_AUTHORITY,
        phoenix_global_config: PHOENIX_GLOBAL_CONFIGURATION,
        phoenix_program: PHOENIX_PROGRAM_ID,
        ember_program: EMBER_PROGRAM_ID,
        token_program: SPL_TOKEN_PROGRAM_ID,
    }
    .to_account_metas(None);
    accounts.extend(trader_index_metas(&env.ctx));
    Instruction {
        program_id: env.program_id,
        accounts,
        data: equinox_core_program::instruction::Deposit {
            basket_id: basket.basket_id,
            usdc_amount,
            trader_index_counts: trader_index_counts(&env.ctx),
        }
        .data(),
    }
}

pub fn open_ix(env: &Env, basket: &Basket, legs: &[(FixtureMarket, OpenLeg)]) -> Instruction {
    let a = &env.ctx.fixture.addresses;
    let mut accounts = equinox_core_program::accounts::Open {
        owner: basket.owner,
        config: config_pda(&env.program_id),
        basket: basket.pda,
        basket_trader_account: basket.trader_account,
        perp_asset_map: addr(&a.perp_asset_map),
        phoenix_log_authority: PHOENIX_LOG_AUTHORITY,
        phoenix_global_config: PHOENIX_GLOBAL_CONFIGURATION,
        phoenix_program: PHOENIX_PROGRAM_ID,
    }
    .to_account_metas(None);
    accounts.extend(trader_index_metas(&env.ctx));
    for (market, _) in legs {
        accounts.extend(market_metas(market));
    }
    Instruction {
        program_id: env.program_id,
        accounts,
        data: equinox_core_program::instruction::Open {
            basket_id: basket.basket_id,
            legs: legs.iter().map(|(_, leg)| leg.clone()).collect(),
            trader_index_counts: trader_index_counts(&env.ctx),
        }
        .data(),
    }
}

pub fn close_ix(env: &Env, basket: &Basket, legs: &[(FixtureMarket, CloseLeg)]) -> Instruction {
    let a = &env.ctx.fixture.addresses;
    let mut accounts = equinox_core_program::accounts::Close {
        owner: basket.owner,
        basket: basket.pda,
        basket_trader_account: basket.trader_account,
        perp_asset_map: addr(&a.perp_asset_map),
        phoenix_log_authority: PHOENIX_LOG_AUTHORITY,
        phoenix_global_config: PHOENIX_GLOBAL_CONFIGURATION,
        phoenix_program: PHOENIX_PROGRAM_ID,
        hawkeye_program: HAWKEYE_ID,
    }
    .to_account_metas(None);
    accounts.extend(trader_index_metas(&env.ctx));
    for (market, _) in legs {
        accounts.extend(market_metas(market));
    }
    Instruction {
        program_id: env.program_id,
        accounts,
        data: equinox_core_program::instruction::Close {
            basket_id: basket.basket_id,
            legs: legs.iter().map(|(_, leg)| leg.clone()).collect(),
            trader_index_counts: trader_index_counts(&env.ctx),
        }
        .data(),
    }
}

pub fn withdraw_ix(env: &Env, basket: &Basket, collateral_amount: u64) -> Instruction {
    let a = &env.ctx.fixture.addresses;
    let mut accounts = equinox_core_program::accounts::Withdraw {
        owner: basket.owner,
        basket: basket.pda,
        basket_trader_account: basket.trader_account,
        owner_usdc: basket.owner_usdc,
        basket_collateral: basket.collateral,
        basket_usdc: basket.usdc,
        usdc_mint: env.ctx.fake_usdc_mint(),
        collateral_mint: env.ctx.phoenix_collateral_mint(),
        ember_state: addr(&a.ember_state),
        ember_vault: addr(&a.ember_vault),
        perp_asset_map: addr(&a.perp_asset_map),
        global_vault: addr(&a.global_vault),
        withdraw_queue: addr(&a.withdraw_queue),
        phoenix_log_authority: PHOENIX_LOG_AUTHORITY,
        phoenix_global_config: PHOENIX_GLOBAL_CONFIGURATION,
        phoenix_program: PHOENIX_PROGRAM_ID,
        ember_program: EMBER_PROGRAM_ID,
        token_program: SPL_TOKEN_PROGRAM_ID,
    }
    .to_account_metas(None);
    accounts.extend(trader_index_metas(&env.ctx));
    Instruction {
        program_id: env.program_id,
        accounts,
        data: equinox_core_program::instruction::Withdraw {
            basket_id: basket.basket_id,
            collateral_amount,
            trader_index_counts: trader_index_counts(&env.ctx),
        }
        .data(),
    }
}

pub fn claim_ix(env: &Env, basket: &Basket) -> Instruction {
    let a = &env.ctx.fixture.addresses;
    Instruction {
        program_id: env.program_id,
        accounts: equinox_core_program::accounts::Claim {
            owner: basket.owner,
            basket: basket.pda,
            owner_usdc: basket.owner_usdc,
            basket_collateral: basket.collateral,
            basket_usdc: basket.usdc,
            usdc_mint: env.ctx.fake_usdc_mint(),
            collateral_mint: env.ctx.phoenix_collateral_mint(),
            ember_state: addr(&a.ember_state),
            ember_vault: addr(&a.ember_vault),
            ember_program: EMBER_PROGRAM_ID,
            token_program: SPL_TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: equinox_core_program::instruction::Claim {
            basket_id: basket.basket_id,
        }
        .data(),
    }
}

/// Put tokens straight into a basket's token accounts, outside Equinox, the
/// way a later-settled Phoenix withdrawal or a direct transfer arrives:
/// `collateral` is wrapped through Ember by the owner and sent to the basket's
/// collateral account; `usdc` is minted into the basket's USDC account.
pub fn send_to_basket_directly(env: &mut Env, basket: &Basket, collateral: u64, usdc: u64) {
    if collateral > 0 {
        let wrap: Instruction = phoenix_rise::ix::ember_deposit::create_ember_deposit_ix(
            phoenix_rise::ix::ember_deposit::EmberDepositParams::builder()
                .trader(basket.owner)
                .usdc_mint(env.ctx.fake_usdc_mint())
                .canonical_mint(env.ctx.phoenix_collateral_mint())
                .trader_usdc_account(basket.owner_usdc)
                .trader_phoenix_account(basket.owner_collateral)
                .amount(collateral)
                .build()
                .unwrap(),
        )
        .unwrap()
        .into();
        let mut data = vec![3u8]; // SPL Token Transfer
        data.extend_from_slice(&collateral.to_le_bytes());
        let transfer = Instruction {
            program_id: SPL_TOKEN_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(basket.owner_collateral, false),
                AccountMeta::new(basket.collateral, false),
                AccountMeta::new_readonly(basket.owner, true),
            ],
            data,
        };
        env.ctx.send_instructions(
            vec![wrap, transfer],
            OWNER_SEED,
            "send-collateral-to-basket",
        );
    }
    if usdc > 0 {
        env.ctx.mint_fake_usdc_to_token_account(basket.usdc, usdc);
    }
}

/// Price limit in ticks for a market at `price_usd`.
pub fn ticks(env: &Env, market: &FixtureMarket, price_usd: f64) -> u64 {
    let quote_decimals = env.ctx.fixture_mint("fakeUsdc").decimals;
    market.price_usd_to_ticks(price_usd, quote_decimals)
}

pub fn open_leg(
    env: &Env,
    symbol: &str,
    side: LegSide,
    num_base_lots: u64,
    limit_usd: f64,
) -> (FixtureMarket, OpenLeg) {
    let market = env.ctx.market(symbol);
    let limit_price_in_ticks = ticks(env, &market, limit_usd);
    (
        market,
        OpenLeg {
            side,
            num_base_lots,
            limit_price_in_ticks,
        },
    )
}

pub fn close_leg(env: &Env, symbol: &str, limit_usd: f64) -> (FixtureMarket, CloseLeg) {
    let market = env.ctx.market(symbol);
    let limit_price_in_ticks = ticks(env, &market, limit_usd);
    (
        market,
        CloseLeg {
            limit_price_in_ticks,
        },
    )
}

/// Standard 3-leg basket used by tests: long BTC, long ETH, short SOL, with
/// price limits 2% through the mid.
pub fn three_legs(env: &Env) -> Vec<(FixtureMarket, OpenLeg)> {
    vec![
        open_leg(env, "BTC", LegSide::Long, 20, BTC_MID * 1.02),
        open_leg(env, "ETH", LegSide::Long, 60, ETH_MID * 1.02),
        open_leg(env, "SOL", LegSide::Short, 150, SOL_MID * 0.98),
    ]
}

/// Close limits for `three_legs`: sell longs no lower than 2% under the mid,
/// buy back the short no higher than 2% over it.
pub fn three_close_legs(env: &Env) -> Vec<(FixtureMarket, CloseLeg)> {
    vec![
        close_leg(env, "BTC", BTC_MID * 0.98),
        close_leg(env, "ETH", ETH_MID * 0.98),
        close_leg(env, "SOL", SOL_MID * 1.02),
    ]
}

#[allow(clippy::result_large_err)]
pub fn send(
    ix: Instruction,
    fee_payer_seed: &str,
    env: &mut Env,
) -> Result<TransactionMetadata, FailedTransactionMetadata> {
    env.ctx.try_send_instructions_with_metadata(
        vec![
            ComputeBudgetInstruction::set_compute_unit_limit(COMPUTE_UNIT_LIMIT),
            ix,
        ],
        fee_payer_seed,
    )
}

pub fn send_ok(ix: Instruction, label: &str, env: &mut Env) -> TransactionMetadata {
    send_ok_as(ix, OWNER_SEED, label, env)
}

pub fn send_ok_as(
    ix: Instruction,
    fee_payer_seed: &str,
    label: &str,
    env: &mut Env,
) -> TransactionMetadata {
    send(ix, fee_payer_seed, env)
        .unwrap_or_else(|e| panic!("{label} failed: {:?}\n{}", e.err, e.meta.logs.join("\n")))
}

/// Assert the transaction failed and its logs mention `needle` (an Anchor
/// error name or a program log).
pub fn assert_fails_with(
    result: Result<TransactionMetadata, FailedTransactionMetadata>,
    needle: &str,
) {
    match result {
        Ok(meta) => panic!(
            "expected failure containing {needle:?}, but it succeeded:\n{}",
            meta.logs.join("\n")
        ),
        Err(e) => assert!(
            e.meta.logs.iter().any(|l| l.contains(needle)),
            "expected failure containing {needle:?}, got {:?}:\n{}",
            e.err,
            e.meta.logs.join("\n")
        ),
    }
}

/// Active Phoenix positions of a trader account, as `(asset_id, signed base lots)`.
pub fn positions(env: &Env, trader_account: &Pubkey) -> Vec<(u64, i64)> {
    let data = env.ctx.account_data(trader_account);
    let trader = Trader::try_from_account_bytes(&data).expect("trader account should decode");
    trader
        .positions()
        .map(|(asset_id, p)| (asset_id, i64::from(p.base_lot_position())))
        .collect()
}

pub fn token_amount(env: &Env, account: &Pubkey) -> u64 {
    env.ctx.token_amount(account)
}

/// Advance past Phoenix's deposit cooldown and refresh oracle and spline
/// prices so margin checks see fresh marks.
pub fn advance_past_cooldown(env: &mut Env) {
    let slot = env.ctx.svm.get_sysvar::<anchor_lang::prelude::Clock>().slot;
    env.ctx.svm.warp_to_slot(slot + DEPOSIT_COOLDOWN_SLOTS + 1);
    env.ctx.send_fixture_transaction("oracleSetPrices");
    env.ctx.send_fixture_transaction("splineUpdatePrices");
}

pub fn replace_meta(mut ix: Instruction, from: Pubkey, to: Pubkey) -> Instruction {
    let mut replaced = false;
    for meta in ix.accounts.iter_mut() {
        if meta.pubkey == from {
            meta.pubkey = to;
            replaced = true;
        }
    }
    assert!(replaced, "account {from} not found in instruction");
    ix
}
