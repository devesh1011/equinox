// Instruction builders for one basket. They wrap the Codama-generated builders
// with the Phoenix accounts each instruction needs, including the
// `remaining_accounts` the program reads: Phoenix's trader index accounts, then
// (orderbook, spline) per leg.
import { getPhoenixTraderSubaccountAddress, type Authority } from "@ellipsis-labs/rise";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  AccountRole,
  type AccountMeta,
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";

import {
  EQUINOX_CORE_PROGRAM_PROGRAM_ADDRESS,
  findBasketPda,
  getClaimInstructionAsync,
  getCloseBasketInstructionAsync,
  getCloseInstructionAsync,
  getDepositInstructionAsync,
  getOpenInstructionAsync,
  getWithdrawInstructionAsync,
  LegSide,
  MAX_LEGS,
  type TraderIndexCountsArgs,
} from "./generated";
import type { Market, PhoenixAccounts } from "./phoenix";

export type Side = "long" | "short";

export interface OpenLegInput {
  market: Market;
  side: Side;
  /** Exact size in the market's base lots. The leg fills in full or the open reverts. */
  numBaseLots: bigint;
  /** Worst acceptable price in ticks: the maximum for a long, the minimum for a short. */
  limitPriceInTicks: bigint;
}

export interface CloseLegInput {
  market: Market;
  /** Worst acceptable price in ticks: the minimum when selling a long, the maximum when buying back a short. */
  limitPriceInTicks: bigint;
}

export interface BasketContext {
  owner: TransactionSigner;
  basketId: bigint;
  phoenix: PhoenixAccounts;
  /** The owner's USDC account. Defaults to their associated token account. */
  ownerUsdc?: Address;
  programAddress?: Address;
}

export interface BasketAddresses {
  basket: Address;
  traderAccount: Address;
  basketCollateral: Address;
  basketUsdc: Address;
  ownerCollateral: Address;
  ownerUsdc: Address;
}

const programConfig = (ctx: BasketContext) => ({
  programAddress: ctx.programAddress ?? EQUINOX_CORE_PROGRAM_PROGRAM_ADDRESS,
});

async function ata(owner: Address, mint: Address): Promise<Address> {
  const [address] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return address;
}

export async function getBasketAddress(
  owner: Address,
  basketId: bigint,
  programAddress: Address = EQUINOX_CORE_PROGRAM_PROGRAM_ADDRESS,
): Promise<Address> {
  const [basket] = await findBasketPda({ owner, basketId }, { programAddress });
  return basket;
}

/** The basket's Phoenix trader account: portfolio 0, cross subaccount 0. */
export async function getBasketTraderAccount(basket: Address): Promise<Address> {
  return getPhoenixTraderSubaccountAddress({
    authority: basket as Authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
  });
}

export async function getBasketAddresses(ctx: BasketContext): Promise<BasketAddresses> {
  const owner = ctx.owner.address;
  const basket = await getBasketAddress(owner, ctx.basketId, programConfig(ctx).programAddress);
  const { usdcMint, collateralMint } = ctx.phoenix;
  const [traderAccount, basketCollateral, basketUsdc, ownerCollateral, ownerUsdc] =
    await Promise.all([
      getBasketTraderAccount(basket),
      ata(basket, collateralMint),
      ata(basket, usdcMint),
      ata(owner, collateralMint),
      ctx.ownerUsdc ?? ata(owner, usdcMint),
    ]);
  return { basket, traderAccount, basketCollateral, basketUsdc, ownerCollateral, ownerUsdc };
}

function traderIndexCounts(phoenix: PhoenixAccounts): TraderIndexCountsArgs {
  return {
    globalTraderIndex: phoenix.globalTraderIndex.length,
    activeTraderBuffer: phoenix.activeTraderBuffer.length,
  };
}

const writable = (address: Address): AccountMeta => ({ address, role: AccountRole.WRITABLE });

function traderIndexMetas(phoenix: PhoenixAccounts): AccountMeta[] {
  return [...phoenix.globalTraderIndex, ...phoenix.activeTraderBuffer].map(writable);
}

function legMetas(markets: Market[]): AccountMeta[] {
  return markets.flatMap((m) => [writable(m.orderbook), writable(m.spline)]);
}

function withRemaining<T extends Instruction>(ix: T, remaining: AccountMeta[]): T {
  return { ...ix, accounts: [...(ix.accounts ?? []), ...remaining] };
}

function checkLegs(markets: Market[]): void {
  if (markets.length === 0 || markets.length > MAX_LEGS) {
    throw new Error(`A basket has 1 to ${MAX_LEGS} legs, got ${markets.length}`);
  }
  const symbols = new Set(markets.map((m) => m.orderbook));
  if (symbols.size !== markets.length) {
    throw new Error("Each market can appear in a basket only once");
  }
}

/**
 * Create the token accounts the basket instructions expect, if missing: the
 * owner's collateral account (Ember mints there during a deposit) and the
 * basket's collateral and USDC accounts. Idempotent, so it is safe to prepend
 * to a first deposit. `close_basket` returns the basket accounts' rent.
 */
export async function buildCreateTokenAccountsInstructions(
  ctx: BasketContext,
  payer: TransactionSigner = ctx.owner,
): Promise<Instruction[]> {
  const a = await getBasketAddresses(ctx);
  const { usdcMint, collateralMint } = ctx.phoenix;
  const create = (ata: Address, owner: Address, mint: Address) =>
    getCreateAssociatedTokenIdempotentInstruction({ payer, ata, owner, mint });
  return [
    create(a.ownerCollateral, ctx.owner.address, collateralMint),
    create(a.basketCollateral, a.basket, collateralMint),
    create(a.basketUsdc, a.basket, usdcMint),
  ];
}

/** Wrap the owner's USDC and deposit it into the basket's Phoenix account. */
export async function buildDepositInstruction(
  ctx: BasketContext,
  usdcAmount: bigint,
): Promise<Instruction> {
  const a = await getBasketAddresses(ctx);
  const p = ctx.phoenix;
  const ix = await getDepositInstructionAsync(
    {
      owner: ctx.owner,
      basketTraderAccount: a.traderAccount,
      ownerUsdc: a.ownerUsdc,
      usdcMint: p.usdcMint,
      collateralMint: p.collateralMint,
      emberState: p.emberState,
      emberVault: p.emberVault,
      globalVault: p.globalVault,
      basketId: ctx.basketId,
      usdcAmount,
      traderIndexCounts: traderIndexCounts(p),
    },
    programConfig(ctx),
  );
  return withRemaining(ix, traderIndexMetas(p));
}

/** Open every leg in one instruction, all or nothing. */
export async function buildOpenInstruction(
  ctx: BasketContext,
  legs: OpenLegInput[],
): Promise<Instruction> {
  checkLegs(legs.map((l) => l.market));
  const a = await getBasketAddresses(ctx);
  const p = ctx.phoenix;
  const ix = await getOpenInstructionAsync(
    {
      owner: ctx.owner,
      basketTraderAccount: a.traderAccount,
      perpAssetMap: p.perpAssetMap,
      basketId: ctx.basketId,
      legs: legs.map((l) => ({
        side: l.side === "long" ? LegSide.Long : LegSide.Short,
        numBaseLots: l.numBaseLots,
        limitPriceInTicks: l.limitPriceInTicks,
      })),
      traderIndexCounts: traderIndexCounts(p),
    },
    programConfig(ctx),
  );
  return withRemaining(ix, [...traderIndexMetas(p), ...legMetas(legs.map((l) => l.market))]);
}

/**
 * Close every position in one instruction. List every market the basket holds:
 * the program reverts if any position remains afterwards.
 */
export async function buildCloseInstruction(
  ctx: BasketContext,
  legs: CloseLegInput[],
): Promise<Instruction> {
  checkLegs(legs.map((l) => l.market));
  const a = await getBasketAddresses(ctx);
  const p = ctx.phoenix;
  const ix = await getCloseInstructionAsync(
    {
      owner: ctx.owner,
      basketTraderAccount: a.traderAccount,
      perpAssetMap: p.perpAssetMap,
      basketId: ctx.basketId,
      legs: legs.map((l) => ({ limitPriceInTicks: l.limitPriceInTicks })),
      traderIndexCounts: traderIndexCounts(p),
    },
    programConfig(ctx),
  );
  return withRemaining(ix, [...traderIndexMetas(p), ...legMetas(legs.map((l) => l.market))]);
}

/**
 * Withdraw free collateral and pay the basket's holdings to the owner as USDC.
 * If Phoenix queues the withdrawal, collect it later with `buildClaimInstruction`.
 */
export async function buildWithdrawInstruction(
  ctx: BasketContext,
  collateralAmount: bigint,
): Promise<Instruction> {
  const a = await getBasketAddresses(ctx);
  const p = ctx.phoenix;
  const ix = await getWithdrawInstructionAsync(
    {
      owner: ctx.owner,
      basketTraderAccount: a.traderAccount,
      ownerUsdc: a.ownerUsdc,
      usdcMint: p.usdcMint,
      collateralMint: p.collateralMint,
      emberState: p.emberState,
      emberVault: p.emberVault,
      perpAssetMap: p.perpAssetMap,
      globalVault: p.globalVault,
      withdrawQueue: p.withdrawQueue,
      basketId: ctx.basketId,
      collateralAmount,
      traderIndexCounts: traderIndexCounts(p),
    },
    programConfig(ctx),
  );
  return withRemaining(ix, traderIndexMetas(p));
}

/** Pay out whatever the basket's own token accounts hold, such as a settled queued withdrawal. */
export async function buildClaimInstruction(ctx: BasketContext): Promise<Instruction> {
  const a = await getBasketAddresses(ctx);
  const p = ctx.phoenix;
  return getClaimInstructionAsync(
    {
      owner: ctx.owner,
      ownerUsdc: a.ownerUsdc,
      usdcMint: p.usdcMint,
      collateralMint: p.collateralMint,
      emberState: p.emberState,
      emberVault: p.emberVault,
      basketId: ctx.basketId,
    },
    programConfig(ctx),
  );
}

/** Close the basket's empty token accounts and return their rent to the owner. */
export async function buildCloseBasketInstruction(ctx: BasketContext): Promise<Instruction> {
  const p = ctx.phoenix;
  return getCloseBasketInstructionAsync(
    {
      owner: ctx.owner,
      usdcMint: p.usdcMint,
      collateralMint: p.collateralMint,
      basketId: ctx.basketId,
    },
    programConfig(ctx),
  );
}
