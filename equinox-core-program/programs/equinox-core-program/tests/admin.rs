//! Program config, pause switch and closing a basket's token accounts.

mod common;

use common::*;

const DEPOSIT_USDC: u64 = 1_000 * USDC;

#[test]
fn only_the_upgrade_authority_can_initialize_the_config_once() {
    let mut env = setup_without_config();
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);

    let ix = initialize_config_ix(&env, attacker, attacker);
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "NotUpgradeAuthority");

    // A ProgramData account that is not this program's is rejected too.
    let other = program_data_address(&anchor_lang::prelude::Pubkey::new_unique());
    let ix = replace_meta(
        initialize_config_ix(&env, env.admin, env.admin),
        program_data_address(&env.program_id),
        other,
    );
    assert!(send(ix, ADMIN_SEED, &mut env).is_err());

    send_ok_as(
        initialize_config_ix(&env, env.admin, env.admin),
        ADMIN_SEED,
        "initialize config",
        &mut env,
    );
    let ix = initialize_config_ix(&env, env.admin, attacker);
    assert_fails_with(send(ix, ADMIN_SEED, &mut env), "already in use");
}

#[test]
fn deposit_and_open_need_the_config() {
    let mut env = setup_without_config();
    let basket = create_basket(&mut env, 1);
    assert_fails_with(
        send(
            deposit_ix(&env, &basket, DEPOSIT_USDC),
            OWNER_SEED,
            &mut env,
        ),
        "AccountNotInitialized",
    );
}

#[test]
fn pause_blocks_new_risk_but_never_exits() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    send_ok(deposit_ix(&env, &basket, DEPOSIT_USDC), "deposit", &mut env);
    send_ok(open_ix(&env, &basket, &three_legs(&env)), "open", &mut env);

    send_ok_as(
        set_paused_ix(&env, env.admin, true),
        ADMIN_SEED,
        "pause",
        &mut env,
    );
    assert_fails_with(
        send(deposit_ix(&env, &basket, USDC), OWNER_SEED, &mut env),
        "ProgramPaused",
    );
    assert_fails_with(
        send(
            open_ix(&env, &basket, &three_legs(&env)),
            OWNER_SEED,
            &mut env,
        ),
        "ProgramPaused",
    );

    // Owners can still close, withdraw, claim and close the basket.
    send_ok(
        close_ix(&env, &basket, &three_close_legs(&env)),
        "close while paused",
        &mut env,
    );
    advance_past_cooldown(&mut env);
    send_ok(
        withdraw_ix(&env, &basket, 500 * USDC),
        "withdraw while paused",
        &mut env,
    );
    send_to_basket_directly(&mut env, &basket, 0, USDC);
    send_ok(claim_ix(&env, &basket), "claim while paused", &mut env);

    send_ok_as(
        set_paused_ix(&env, env.admin, false),
        ADMIN_SEED,
        "unpause",
        &mut env,
    );
    send_ok(
        deposit_ix(&env, &basket, USDC),
        "deposit after unpause",
        &mut env,
    );

    send_ok_as(
        set_paused_ix(&env, env.admin, true),
        ADMIN_SEED,
        "pause",
        &mut env,
    );
    send_ok(
        close_basket_ix(&env, &basket),
        "close basket while paused",
        &mut env,
    );
}

#[test]
fn only_the_admin_can_pause() {
    let mut env = setup();
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    assert_fails_with(
        send(set_paused_ix(&env, attacker, true), ATTACKER_SEED, &mut env),
        "NotAdmin",
    );
    assert_fails_with(
        send(
            transfer_admin_ix(&env, attacker, attacker),
            ATTACKER_SEED,
            &mut env,
        ),
        "NotAdmin",
    );
}

#[test]
fn admin_transfer_takes_effect_only_when_accepted() {
    let mut env = setup();
    let new_admin = env.ctx.signer_pubkey(NEW_ADMIN_SEED);
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);

    assert_fails_with(
        send(accept_admin_ix(&env, new_admin), NEW_ADMIN_SEED, &mut env),
        "NotPendingAdmin",
    );
    send_ok_as(
        transfer_admin_ix(&env, env.admin, new_admin),
        ADMIN_SEED,
        "propose new admin",
        &mut env,
    );
    // Until accepted, the old admin is still in charge.
    assert_fails_with(
        send(
            set_paused_ix(&env, new_admin, true),
            NEW_ADMIN_SEED,
            &mut env,
        ),
        "NotAdmin",
    );
    assert_fails_with(
        send(accept_admin_ix(&env, attacker), ATTACKER_SEED, &mut env),
        "NotPendingAdmin",
    );

    send_ok_as(
        accept_admin_ix(&env, new_admin),
        NEW_ADMIN_SEED,
        "accept admin",
        &mut env,
    );
    assert_fails_with(
        send(set_paused_ix(&env, env.admin, true), ADMIN_SEED, &mut env),
        "NotAdmin",
    );
    send_ok_as(
        set_paused_ix(&env, new_admin, true),
        NEW_ADMIN_SEED,
        "new admin pauses",
        &mut env,
    );
    // The pending slot is cleared, so it cannot be accepted twice.
    assert_fails_with(
        send(accept_admin_ix(&env, new_admin), NEW_ADMIN_SEED, &mut env),
        "NotPendingAdmin",
    );
}

#[test]
fn close_basket_returns_token_account_rent_to_the_owner() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    send_to_basket_directly(&mut env, &basket, 30 * USDC, 20 * USDC);

    assert_fails_with(
        send(close_basket_ix(&env, &basket), OWNER_SEED, &mut env),
        "BasketNotEmpty",
    );

    send_ok(claim_ix(&env, &basket), "claim", &mut env);
    let rent = lamports(&env, &basket.collateral) + lamports(&env, &basket.usdc);
    assert!(rent > 0);
    let owner_before = lamports(&env, &basket.owner);
    send_ok(close_basket_ix(&env, &basket), "close basket", &mut env);
    const SIGNATURE_FEE: u64 = 5_000;
    assert_eq!(
        lamports(&env, &basket.owner),
        owner_before + rent - SIGNATURE_FEE
    );
    assert!(env
        .ctx
        .svm
        .get_account(&basket.collateral)
        .is_none_or(|a| a.lamports == 0));
    assert!(env
        .ctx
        .svm
        .get_account(&basket.usdc)
        .is_none_or(|a| a.lamports == 0));
}

#[test]
fn only_the_owner_can_close_a_basket() {
    let mut env = setup();
    let basket = create_basket(&mut env, 1);
    let attacker = env.ctx.signer_pubkey(ATTACKER_SEED);
    let ix = replace_meta(close_basket_ix(&env, &basket), basket.owner, attacker);
    assert_fails_with(send(ix, ATTACKER_SEED, &mut env), "ConstraintSeeds");
}
