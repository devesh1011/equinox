//! End-to-end tests for Equinox against Phoenix's mainnet program binaries.

mod common;

use anchor_lang::prelude::Pubkey;
use common::*;
use equinox_core_program::{CloseLeg, LegSide, OpenLeg};

const DEPOSIT_USDC: u64 = 10_000 * USDC;

fn funded_basket(env: &mut Env, basket_id: u64) -> Basket {
    let basket = create_basket(env, basket_id);
    send_ok(deposit_ix(env, &basket, DEPOSIT_USDC), "deposit", env);
    basket
}

#[test]
fn full_round_trip_returns_collateral_minus_fees() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);

    // Deposit: USDC leaves the owner, all of it lands in the basket's Phoenix account.
    let usdc_start = token_amount(&env, &basket.owner_usdc);
    let meta = send_ok(deposit_ix(&env, &basket, DEPOSIT_USDC), "deposit", &mut env);
    eprintln!("deposit: {} CU", meta.compute_units_consumed);
    assert_eq!(
        token_amount(&env, &basket.owner_usdc),
        usdc_start - DEPOSIT_USDC
    );
    assert_eq!(
        token_amount(&env, &basket.collateral),
        0,
        "everything wrapped is deposited"
    );

    // Open 3 legs in one instruction.
    let legs = three_legs(&env);
    let meta = send_ok(open_ix(&env, &basket, &legs), "open", &mut env);
    eprintln!("open 3 legs: {} CU", meta.compute_units_consumed);
    let mut open_positions = positions(&env, &basket.trader_account);
    open_positions.sort();
    let mut sizes: Vec<i64> = open_positions.iter().map(|(_, lots)| *lots).collect();
    sizes.sort();
    assert_eq!(
        sizes,
        vec![-150, 20, 60],
        "each leg filled in full with the right sign"
    );

    // Close: sides and sizes are read on-chain; the basket ends flat.
    let meta = send_ok(
        close_ix(&env, &basket, &three_close_legs(&env)),
        "close",
        &mut env,
    );
    eprintln!("close 3 legs: {} CU", meta.compute_units_consumed);
    assert!(
        positions(&env, &basket.trader_account).is_empty(),
        "basket is flat after close"
    );

    // Withdraw most of the collateral back to the owner as USDC.
    advance_past_cooldown(&mut env);
    let withdraw_amount = DEPOSIT_USDC - 100 * USDC;
    let before = token_amount(&env, &basket.owner_usdc);
    let meta = send_ok(
        withdraw_ix(&env, &basket, withdraw_amount),
        "withdraw",
        &mut env,
    );
    eprintln!("withdraw: {} CU", meta.compute_units_consumed);
    assert_eq!(
        token_amount(&env, &basket.owner_usdc) - before,
        withdraw_amount
    );
    assert_eq!(
        token_amount(&env, &basket.collateral),
        0,
        "nothing is left in the basket token account"
    );
}

#[test]
fn unfillable_leg_reverts_the_whole_open() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    let trader_before = env.ctx.account_data(&basket.trader_account);

    // SOL short with a minimum sell price far above the market cannot fill.
    let mut legs = three_legs(&env);
    legs[2] = open_leg(&env, "SOL", LegSide::Short, 150, SOL_MID * 1.5);
    let result = send(open_ix(&env, &basket, &legs), OWNER_SEED, &mut env);
    assert_fails_with(result, PHX_IOC_MINIMUM_NOT_MET);
    assert_eq!(
        env.ctx.account_data(&basket.trader_account),
        trader_before,
        "trader account must be byte-identical after a failed open"
    );
}

#[test]
fn partial_fill_is_rejected() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    // A size far beyond the book's depth inside the price limit cannot fill in full.
    let legs = vec![open_leg(
        &env,
        "BTC",
        LegSide::Long,
        1_000_000,
        BTC_MID * 1.001,
    )];
    let result = send(open_ix(&env, &basket, &legs), OWNER_SEED, &mut env);
    assert_fails_with(result, PHX_IOC_MINIMUM_NOT_MET);
    assert!(positions(&env, &basket.trader_account).is_empty());
}

#[test]
fn close_fails_if_a_position_would_remain() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    send_ok(open_ix(&env, &basket, &three_legs(&env)), "open", &mut env);

    // Only list two of the three markets.
    let legs = three_close_legs(&env)[..2].to_vec();
    assert_fails_with(
        send(close_ix(&env, &basket, &legs), OWNER_SEED, &mut env),
        "PositionsRemainAfterClose",
    );
    assert_eq!(positions(&env, &basket.trader_account).len(), 3);
}

#[test]
fn close_reverts_when_a_leg_cannot_fill_within_its_limit() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    send_ok(open_ix(&env, &basket, &three_legs(&env)), "open", &mut env);

    // Selling the BTC long no lower than 50% above the mid cannot fill.
    let mut legs = three_close_legs(&env);
    legs[0] = close_leg(&env, "BTC", BTC_MID * 1.5);
    assert_fails_with(
        send(close_ix(&env, &basket, &legs), OWNER_SEED, &mut env),
        PHX_IOC_MINIMUM_NOT_MET,
    );
    assert_eq!(
        positions(&env, &basket.trader_account).len(),
        3,
        "nothing closed"
    );
}

#[test]
fn another_wallet_cannot_act_on_a_basket() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    send_ok(open_ix(&env, &basket, &three_legs(&env)), "open", &mut env);
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    let attacker_usdc = create_ata(
        ATTACKER_SEED,
        attacker,
        env.ctx.fake_usdc_mint(),
        &mut env.ctx,
    );
    env.ctx
        .mint_fake_usdc_to_token_account(attacker_usdc, 1_000 * USDC);

    // The attacker signs in place of the owner. The basket PDA no longer matches
    // the seeds derived from the signer, so every instruction is rejected.
    let as_attacker = |ix| {
        replace_meta(
            replace_meta(ix, basket.owner, attacker),
            basket.owner_usdc,
            attacker_usdc,
        )
    };
    let ix = replace_meta(
        open_ix(&env, &basket, &three_legs(&env)),
        basket.owner,
        attacker,
    );
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");
    let ix = replace_meta(
        close_ix(&env, &basket, &three_close_legs(&env)),
        basket.owner,
        attacker,
    );
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");
    let ix = as_attacker(deposit_ix(&env, &basket, USDC));
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");
    advance_past_cooldown(&mut env);
    let ix = as_attacker(withdraw_ix(&env, &basket, USDC));
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");
}

#[test]
fn owner_cannot_withdraw_to_someone_elses_usdc_account() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    let attacker_usdc = create_ata(
        ATTACKER_SEED,
        attacker,
        env.ctx.fake_usdc_mint(),
        &mut env.ctx,
    );
    advance_past_cooldown(&mut env);
    let ix = replace_meta(
        withdraw_ix(&env, &basket, USDC),
        basket.owner_usdc,
        attacker_usdc,
    );
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "ConstraintTokenOwner");
}

#[test]
fn wrong_trader_account_is_rejected() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    let other_trader = phoenix_trader_account(&Pubkey::new_unique());
    let ix = replace_meta(
        open_ix(&env, &basket, &three_legs(&env)),
        basket.trader_account,
        other_trader,
    );
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "InvalidTraderAccount");
}

#[test]
fn wrong_program_ids_are_rejected() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    let fake_program = Pubkey::new_unique();
    let ix = replace_meta(
        open_ix(&env, &basket, &three_legs(&env)),
        equinox_core_program::phoenix::PHOENIX_PROGRAM_ID,
        fake_program,
    );
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "ConstraintAddress");

    let ix = replace_meta(
        close_ix(&env, &basket, &three_close_legs(&env)),
        equinox_core_program::phoenix::HAWKEYE_ID,
        fake_program,
    );
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "ConstraintAddress");

    advance_past_cooldown(&mut env);
    let ix = replace_meta(
        withdraw_ix(&env, &basket, USDC),
        equinox_core_program::phoenix::EMBER_PROGRAM_ID,
        fake_program,
    );
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "ConstraintAddress");
}

#[test]
fn wrong_basket_token_account_is_rejected() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    // A collateral account owned by someone else is not the basket's ATA.
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    let collateral_mint = env.ctx.phoenix_collateral_mint();
    let attacker_collateral = create_ata(ATTACKER_SEED, attacker, collateral_mint, &mut env.ctx);
    let ix = replace_meta(
        deposit_ix(&env, &basket, USDC),
        basket.collateral,
        attacker_collateral,
    );
    assert_fails_with(
        send(ix, OWNER_SEED, &mut env),
        "caused by account: basket_collateral",
    );
    let ix = replace_meta(
        withdraw_ix(&env, &basket, USDC),
        basket.collateral,
        attacker_collateral,
    );
    assert_fails_with(
        send(ix, OWNER_SEED, &mut env),
        "caused by account: basket_collateral",
    );
}

#[test]
fn withdraw_respects_phoenix_deposit_cooldown() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    assert_fails_with(
        send(withdraw_ix(&env, &basket, USDC), OWNER_SEED, &mut env),
        PHX_DEPOSIT_COOLDOWN,
    );
    advance_past_cooldown(&mut env);
    send_ok(
        withdraw_ix(&env, &basket, USDC),
        "withdraw after cooldown",
        &mut env,
    );
}

#[test]
fn withdrawing_more_than_free_collateral_fails() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    advance_past_cooldown(&mut env);
    let result = send(
        withdraw_ix(&env, &basket, DEPOSIT_USDC + 1),
        OWNER_SEED,
        &mut env,
    );
    assert_fails_with(result, PHX_INSUFFICIENT_COLLATERAL);

    // With positions open, collateral backing them is not free.
    send_ok(open_ix(&env, &basket, &three_legs(&env)), "open", &mut env);
    let result = send(
        withdraw_ix(&env, &basket, DEPOSIT_USDC - 10 * USDC),
        OWNER_SEED,
        &mut env,
    );
    assert_fails_with(result, PHX_INSUFFICIENT_COLLATERAL);
    // Free collateral above the margin requirement can still be withdrawn.
    send_ok(
        withdraw_ix(&env, &basket, 100 * USDC),
        "withdraw free collateral",
        &mut env,
    );
}

#[test]
fn invalid_leg_lists_are_rejected() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);

    assert_fails_with(
        send(open_ix(&env, &basket, &[]), OWNER_SEED, &mut env),
        "InvalidLegCount",
    );

    let seven: Vec<_> = (0..7)
        .map(|_| open_leg(&env, "BTC", LegSide::Long, 1, BTC_MID * 1.02))
        .collect();
    assert_fails_with(
        send(open_ix(&env, &basket, &seven), OWNER_SEED, &mut env),
        "InvalidLegCount",
    );

    let dup = vec![
        open_leg(&env, "BTC", LegSide::Long, 1, BTC_MID * 1.02),
        open_leg(&env, "BTC", LegSide::Short, 1, BTC_MID * 0.98),
    ];
    assert_fails_with(
        send(open_ix(&env, &basket, &dup), OWNER_SEED, &mut env),
        "DuplicateMarket",
    );

    let zero = vec![open_leg(&env, "BTC", LegSide::Long, 0, BTC_MID * 1.02)];
    assert_fails_with(
        send(open_ix(&env, &basket, &zero), OWNER_SEED, &mut env),
        "ZeroLegSize",
    );

    let (market, _) = open_leg(&env, "BTC", LegSide::Long, 1, BTC_MID);
    let no_limit = vec![(
        market,
        OpenLeg {
            side: LegSide::Long,
            num_base_lots: 1,
            limit_price_in_ticks: 0,
        },
    )];
    assert_fails_with(
        send(open_ix(&env, &basket, &no_limit), OWNER_SEED, &mut env),
        "ZeroPriceLimit",
    );

    let (market, _) = close_leg(&env, "BTC", BTC_MID);
    let no_close_limit = vec![(
        market,
        CloseLeg {
            limit_price_in_ticks: 0,
        },
    )];
    assert_fails_with(
        send(
            close_ix(&env, &basket, &no_close_limit),
            OWNER_SEED,
            &mut env,
        ),
        "ZeroPriceLimit",
    );

    assert_fails_with(
        send(deposit_ix(&env, &basket, 0), OWNER_SEED, &mut env),
        "ZeroAmount",
    );
}

#[test]
fn baskets_are_isolated_from_each_other() {
    let mut env = setup();
    let a = funded_basket(&mut env, 1);
    let b = funded_basket(&mut env, 2);
    assert_ne!(a.trader_account, b.trader_account);

    // Both baskets hold BTC; closing A must leave B's BTC untouched.
    send_ok(open_ix(&env, &a, &three_legs(&env)), "open A", &mut env);
    let b_legs = vec![open_leg(&env, "BTC", LegSide::Short, 10, BTC_MID * 0.98)];
    send_ok(open_ix(&env, &b, &b_legs), "open B", &mut env);

    send_ok(
        close_ix(&env, &a, &three_close_legs(&env)),
        "close A",
        &mut env,
    );
    assert!(positions(&env, &a.trader_account).is_empty());
    let b_positions = positions(&env, &b.trader_account);
    assert_eq!(b_positions.len(), 1);
    assert_eq!(b_positions[0].1, -10);
}

#[test]
fn claim_pays_out_everything_the_basket_holds() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    send_to_basket_directly(&mut env, &basket, 300 * USDC, 200 * USDC);
    assert_eq!(token_amount(&env, &basket.collateral), 300 * USDC);
    assert_eq!(token_amount(&env, &basket.usdc), 200 * USDC);

    let before = token_amount(&env, &basket.owner_usdc);
    send_ok(claim_ix(&env, &basket), "claim", &mut env);
    assert_eq!(token_amount(&env, &basket.owner_usdc) - before, 500 * USDC);
    assert_eq!(token_amount(&env, &basket.collateral), 0);
    assert_eq!(token_amount(&env, &basket.usdc), 0);
}

#[test]
fn claim_with_nothing_to_claim_fails() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    assert_fails_with(
        send(claim_ix(&env, &basket), OWNER_SEED, &mut env),
        "NothingToClaim",
    );
}

#[test]
fn withdraw_also_pays_out_funds_already_in_the_basket() {
    let mut env = setup();
    let basket = funded_basket(&mut env, 1);
    send_to_basket_directly(&mut env, &basket, 40 * USDC, 60 * USDC);
    advance_past_cooldown(&mut env);

    let before = token_amount(&env, &basket.owner_usdc);
    send_ok(
        withdraw_ix(&env, &basket, 1_000 * USDC),
        "withdraw",
        &mut env,
    );
    assert_eq!(
        token_amount(&env, &basket.owner_usdc) - before,
        1_100 * USDC
    );
    assert_eq!(token_amount(&env, &basket.collateral), 0);
    assert_eq!(token_amount(&env, &basket.usdc), 0);
}

#[test]
fn only_the_owner_can_claim_and_only_to_their_own_account() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    send_to_basket_directly(&mut env, &basket, 0, 100 * USDC);
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    let usdc_mint = env.ctx.fake_usdc_mint();
    let attacker_usdc = create_ata(ATTACKER_SEED, attacker, usdc_mint, &mut env.ctx);

    let ix = replace_meta(
        replace_meta(claim_ix(&env, &basket), basket.owner, attacker),
        basket.owner_usdc,
        attacker_usdc,
    );
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");

    let ix = replace_meta(claim_ix(&env, &basket), basket.owner_usdc, attacker_usdc);
    assert_fails_with(send(ix, OWNER_SEED, &mut env), "ConstraintTokenOwner");
    assert_eq!(
        token_amount(&env, &basket.usdc),
        100 * USDC,
        "nothing moved"
    );
}
