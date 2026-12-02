import {
  address,
  compileTransaction,
  createNoopSigner,
  getTransactionEncoder,
  type Address,
  type Blockhash,
} from "@solana/kit";
import { describe, expect, it } from "vitest";

import fixture from "./fixtures/rust-instructions.json";
import {
  buildCloseInstruction,
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildLookupTableInstructions,
  buildOpenInstruction,
  buildTransactionMessage,
  lookupTableAddresses,
  type Market,
  type PhoenixAccounts,
} from "../src";

const MAX_TX_BYTES = 1232;
const p = fixture.inputs.phoenix;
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
const owner = createNoopSigner(address(fixture.inputs.owner));
const ctx = { owner, basketId: 1n, phoenix, programAddress: address(fixture.inputs.programId) };
const latestBlockhash = {
  blockhash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" as Blockhash,
  lastValidBlockHeight: 1n,
};

// Six markets with distinct addresses: the fixture's three, plus three made of
// well-known addresses (any distinct 32-byte keys work for a size check).
const extraKeys: Address[] = [
  "So11111111111111111111111111111111111111112",
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
  "Sysvar1nstructions1111111111111111111111111",
  "SysvarS1otHashes111111111111111111111111111",
  "SysvarStakeHistory1111111111111111111111111",
].map((k) => address(k));
const markets: Market[] = [
  ...fixture.inputs.openLegs.map((l) => ({ orderbook: address(l.market.orderbook), spline: address(l.market.spline) })),
  ...[0, 1, 2].map((i) => ({ orderbook: extraKeys[2 * i], spline: extraKeys[2 * i + 1] })),
].map((keys, i) => ({ symbol: `M${i}`, tickSize: 100n, baseLotsDecimals: 2, ...keys }));

const openLegs = markets.map((market) => ({
  market,
  side: "long" as const,
  numBaseLots: 1n,
  limitPriceInTicks: 1n,
}));

function wireSize(message: Parameters<typeof compileTransaction>[0]): number {
  return getTransactionEncoder().encode(compileTransaction(message)).length;
}

async function lookupTables() {
  const addresses = await lookupTableAddresses(phoenix, markets, ctx.programAddress);
  return { [address("AddressLookupTab1e1111111111111111111111111")]: addresses };
}

describe("transaction size", () => {
  it("a 6-leg open fits in one transaction with the lookup table", async () => {
    const ix = await buildOpenInstruction(ctx, openLegs);
    const size = wireSize(
      buildTransactionMessage({ feePayer: owner, instructions: [ix], latestBlockhash, lookupTables: await lookupTables() }),
    );
    expect(size).toBeLessThanOrEqual(MAX_TX_BYTES);
  });

  it("a 6-leg close fits in one transaction with the lookup table", async () => {
    const ix = await buildCloseInstruction(ctx, openLegs.map(({ market }) => ({ market, limitPriceInTicks: 1n })));
    const size = wireSize(
      buildTransactionMessage({ feePayer: owner, instructions: [ix], latestBlockhash, lookupTables: await lookupTables() }),
    );
    expect(size).toBeLessThanOrEqual(MAX_TX_BYTES);
  });

  it("a first deposit with its token accounts fits without a lookup table", async () => {
    const instructions = [
      ...(await buildCreateTokenAccountsInstructions(ctx)),
      await buildDepositInstruction(ctx, 1_000_000n),
    ];
    expect(wireSize(buildTransactionMessage({ feePayer: owner, instructions, latestBlockhash }))).toBeLessThanOrEqual(
      MAX_TX_BYTES,
    );
  });

  // With one trader index and one active trader buffer account (mainnet today),
  // the largest basket fits without a lookup table, priority fee included.
  it("a 6-leg open and close fit without a lookup table", async () => {
    const open = await buildOpenInstruction(ctx, openLegs);
    const close = await buildCloseInstruction(ctx, openLegs.map(({ market }) => ({ market, limitPriceInTicks: 1n })));
    for (const ix of [open, close]) {
      const message = buildTransactionMessage({
        feePayer: owner,
        instructions: [ix],
        latestBlockhash,
        computeUnitPriceMicroLamports: 10_000n,
      });
      expect(wireSize(message)).toBeLessThanOrEqual(MAX_TX_BYTES);
    }
  });
});

describe("lookup table instructions", () => {
  it("create plus extensions cover every address", async () => {
    const addresses = await lookupTableAddresses(phoenix, markets, ctx.programAddress);
    const { batches } = await buildLookupTableInstructions({
      authority: owner,
      payer: owner,
      recentSlot: 100n,
      addresses,
    });
    expect(batches[0]).toHaveLength(2);
    expect(batches.length).toBe(Math.ceil(addresses.length / 20));
  });
});
