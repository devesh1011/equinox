// The TypeScript builders must produce exactly the instructions the Rust test
// harness runs against Phoenix in LiteSVM. Regenerate the fixture with
// `cargo test --test client_parity` in equinox-core-program.
import {
  address,
  createNoopSigner,
  isSignerRole,
  isWritableRole,
  type Address,
  type Instruction,
} from "@solana/kit";
import { describe, expect, it } from "vitest";

import fixture from "./fixtures/rust-instructions.json";
import {
  buildClaimInstruction,
  buildCloseBasketInstruction,
  buildCloseInstruction,
  buildDepositInstruction,
  buildOpenInstruction,
  buildWithdrawInstruction,
  getAcceptAdminInstructionAsync,
  getBasketAddresses,
  getInitializeConfigInstructionAsync,
  getSetPausedInstructionAsync,
  getTransferAdminInstructionAsync,
  limitPriceInTicks,
  type BasketContext,
  type Market,
  type PhoenixAccounts,
} from "../src";

type RustIx = (typeof fixture.instructions)["deposit"];
const inputs = fixture.inputs;
const programAddress = address(inputs.programId);

const toMarket = (m: (typeof inputs.openLegs)[number]["market"]): Market => ({
  symbol: m.symbol,
  orderbook: address(m.orderbook),
  spline: address(m.spline),
  tickSize: BigInt(m.tickSize),
  baseLotsDecimals: m.baseLotsDecimals,
});

const p = inputs.phoenix;
const phoenix: PhoenixAccounts = {
  usdcMint: address(p.usdcMint),
  collateralMint: address(p.collateralMint),
  emberState: address(p.emberState),
  emberVault: address(p.emberVault),
  globalVault: address(p.globalVault),
  perpAssetMap: address(p.perpAssetMap),
  withdrawQueue: address(p.withdrawQueue),
  globalTraderIndex: p.globalTraderIndex.map((k) => address(k)),
  activeTraderBuffer: p.activeTraderBuffer.map((k) => address(k)),
};

const signer = (key: string) => createNoopSigner(address(key));

const ctx: BasketContext = {
  owner: signer(inputs.owner),
  basketId: BigInt(inputs.basketId),
  phoenix,
  ownerUsdc: address(inputs.ownerUsdc),
  programAddress,
};

function normalize(ix: Instruction) {
  return {
    programId: ix.programAddress as string,
    accounts: (ix.accounts ?? []).map((a) => ({
      address: a.address as string,
      signer: isSignerRole(a.role),
      writable: isWritableRole(a.role),
    })),
    data: Buffer.from(ix.data ?? new Uint8Array()).toString("hex"),
  };
}

function expectSame(ix: Instruction, rust: RustIx) {
  expect(normalize(ix)).toEqual(rust);
}

describe("basket addresses", () => {
  it("derive the same basket, trader account and token accounts", async () => {
    const a = await getBasketAddresses(ctx);
    const d = fixture.derived;
    expect(a.basket).toBe(d.basket);
    expect(a.traderAccount).toBe(d.basketTraderAccount);
    expect(a.basketCollateral).toBe(d.basketCollateral);
    expect(a.basketUsdc).toBe(d.basketUsdc);
    expect(a.ownerCollateral).toBe(d.ownerCollateral);
  });
});

describe("basket instructions match the Rust harness byte for byte", () => {
  it("deposit", async () => {
    expectSame(await buildDepositInstruction(ctx, BigInt(inputs.depositUsdc)), fixture.instructions.deposit);
  });

  it("open", async () => {
    const legs = inputs.openLegs.map((l) => ({
      market: toMarket(l.market),
      side: l.side as "long" | "short",
      numBaseLots: BigInt(l.numBaseLots),
      limitPriceInTicks: BigInt(l.limitPriceInTicks),
    }));
    expectSame(await buildOpenInstruction(ctx, legs), fixture.instructions.open);
  });

  it("close", async () => {
    const legs = inputs.closeLegs.map((l) => ({
      market: toMarket(l.market),
      limitPriceInTicks: BigInt(l.limitPriceInTicks),
    }));
    expectSame(await buildCloseInstruction(ctx, legs), fixture.instructions.close);
  });

  it("withdraw", async () => {
    expectSame(
      await buildWithdrawInstruction(ctx, BigInt(inputs.withdrawCollateral)),
      fixture.instructions.withdraw,
    );
  });

  it("claim", async () => {
    expectSame(await buildClaimInstruction(ctx), fixture.instructions.claim);
  });

  it("close_basket", async () => {
    expectSame(await buildCloseBasketInstruction(ctx), fixture.instructions.closeBasket);
  });
});

describe("admin instructions match the Rust harness", () => {
  const config = { programAddress };
  const admin = signer(inputs.admin);
  const newAdmin = signer(inputs.newAdmin);

  it("initialize_config", async () => {
    const ix = await getInitializeConfigInstructionAsync({ authority: admin, admin: admin.address }, config);
    expectSame(ix, fixture.instructions.initializeConfig);
  });

  it("set_paused", async () => {
    expectSame(await getSetPausedInstructionAsync({ admin, paused: true }, config), fixture.instructions.setPaused);
  });

  it("transfer_admin", async () => {
    const ix = await getTransferAdminInstructionAsync({ admin, newAdmin: newAdmin.address }, config);
    expectSame(ix, fixture.instructions.transferAdmin);
  });

  it("accept_admin", async () => {
    expectSame(await getAcceptAdminInstructionAsync({ pendingAdmin: newAdmin }, config), fixture.instructions.acceptAdmin);
  });
});

describe("price conversion matches the Rust harness", () => {
  it.each(inputs.ticks.map((t) => [t.market.symbol, t.priceUsd, t.ticks, t.market] as const))(
    "%s at $%d is %s ticks",
    (_symbol, priceUsd, ticks, market) => {
      // Zero slippage on round prices: buy and sell rounding agree.
      expect(limitPriceInTicks(toMarket(market), "buy", priceUsd, 0)).toBe(BigInt(ticks));
      expect(limitPriceInTicks(toMarket(market), "sell", priceUsd, 0)).toBe(BigInt(ticks));
    },
  );
});

export type { Address };
