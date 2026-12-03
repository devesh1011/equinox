/**
 * Open a basket from the connected wallet:
 * 1. Pick a basket: one of the owner's registered baskets that is empty, or a new id.
 * 2. For a new id, register its Phoenix trader account. The wallet signs as fee
 *    payer (about 0.0084 SOL rent) and Phoenix co-signs and sends.
 * 3. Deposit the USDC and open every leg in one transaction, through Equinox's
 *    lookup table: one approval, and a failed open leaves the USDC in the wallet.
 *    If the table can't be loaded or the transaction would still be too large,
 *    deposit and open go as two transactions instead.
 */
import {
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildOpenInstruction,
  buildTransactionMessage,
  EQUINOX_LOOKUP_TABLE,
  fetchTraderView,
  getBasketAddress,
  getBasketTraderAccount,
  MAX_COMPUTE_UNITS,
  MAX_TRANSACTION_BYTES,
  registerBasketTrader,
  type OpenLegInput,
  type PhoenixAccounts,
} from "@equinox/client";
import {
  compileTransaction,
  fetchAddressesForLookupTables,
  getTransactionEncoder,
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { currentTotalPnl } from "../baskets";
import { describeError, UserFacingError } from "../errors";
import type { AppClient } from "../providers";

const USDC_DECIMALS = 6;
const REGISTRATION_WAIT_MS = 60_000;
/** Measured on mainnet: about 75k for the deposit and 135k–155k per leg. */
const computeUnitsFor = (legs: number) => Math.min(MAX_COMPUTE_UNITS, 150_000 + 200_000 * legs);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The lowest basket id that is either unregistered or registered but empty (no
 * collateral, no positions), so a retry or a fully closed basket is reused
 * instead of paying for another trader account.
 */
async function pickBasket(client: AppClient, owner: Address): Promise<{ basketId: bigint; registered: boolean }> {
  for (let basketId = 0n; ; basketId++) {
    const trader = await getBasketTraderAccount(await getBasketAddress(owner, basketId));
    const { value } = await client.rpc.getAccountInfo(trader, { encoding: "base64" }).send();
    if (!value) return { basketId, registered: false };
    const view = await fetchTraderView(trader);
    if (view.collateral === 0n && view.positions.length === 0) return { basketId, registered: true };
  }
}

async function waitForAccount(client: AppClient, account: Address): Promise<void> {
  const deadline = Date.now() + REGISTRATION_WAIT_MS;
  while (Date.now() < deadline) {
    const { value } = await client.rpc.getAccountInfo(account, { encoding: "base64" }).send();
    if (value) return;
    await sleep(2_000);
  }
  throw new Error("Phoenix didn't confirm the basket account in time. Nothing was deposited; try again.");
}

/**
 * Deposit and open as one transaction through the lookup table, or null when
 * that isn't possible (table not loaded, or still over the size limit).
 */
async function oneTransaction(client: AppClient, owner: TransactionSigner, instructions: Instruction[], legs: number) {
  const tables = await fetchAddressesForLookupTables([EQUINOX_LOOKUP_TABLE], client.rpc).catch(() => null);
  if (!tables) return null;
  const { value: latestBlockhash } = await client.rpc.getLatestBlockhash().send();
  const message = buildTransactionMessage({
    feePayer: owner,
    instructions,
    latestBlockhash,
    computeUnitLimit: computeUnitsFor(legs),
    lookupTables: tables,
  });
  const bytes = getTransactionEncoder().encode(compileTransaction(message)).length;
  return bytes <= MAX_TRANSACTION_BYTES ? message : null;
}

export type OpenedBasket = {
  basketId: bigint;
  /** Unix seconds, just before the deposit. */
  openedAt: number;
  /** The trader account's total P&L before this basket (non-zero only for a reused account). */
  pnlBaseline: number;
  registerSignature: string | null;
  /** The same signature when deposit and open went in one transaction. */
  depositSignature: string;
  openSignature: string;
};

export async function openBasket({
  client,
  owner,
  phoenix,
  amountUsd,
  orders,
}: {
  client: AppClient;
  owner: TransactionSigner;
  phoenix: PhoenixAccounts;
  amountUsd: number;
  orders: OpenLegInput[];
}): Promise<OpenedBasket> {
  const { basketId, registered } = await pickBasket(client, owner.address);
  const basket = await getBasketAddress(owner.address, basketId);

  let registerSignature: string | null = null;
  let pnlBaseline = 0;
  if (registered) {
    pnlBaseline = await currentTotalPnl(await getBasketTraderAccount(basket));
  } else {
    const { value: latestBlockhash } = await client.rpc.getLatestBlockhash({ commitment: "finalized" }).send();
    const registration = await registerBasketTrader({ basket, feePayer: owner, latestBlockhash });
    registerSignature = registration.signature;
    await waitForAccount(client, registration.traderAccount);
  }

  const openedAt = Math.floor(Date.now() / 1000);
  const ctx = { owner, basketId, phoenix };
  const usdcAmount = BigInt(Math.floor(amountUsd * 10 ** USDC_DECIMALS));
  const deposit = [
    ...(await buildCreateTokenAccountsInstructions(ctx)),
    await buildDepositInstruction(ctx, usdcAmount),
  ];
  const open = await buildOpenInstruction(ctx, orders);
  const result = { basketId, openedAt, pnlBaseline, registerSignature };

  const single = await oneTransaction(client, owner, [...deposit, open], orders.length);
  if (single) {
    // Deposit and open land together or not at all.
    const sent = await client.sendTransaction(single).catch((e: unknown) => {
      const reason = describeError(e);
      throw new UserFacingError(/nothing was sent/i.test(reason) ? reason : `${reason} Nothing was deposited.`);
    });
    return { ...result, depositSignature: sent.context.signature, openSignature: sent.context.signature };
  }
  const deposited = await client.sendTransaction(deposit);
  const opened = await client.sendTransaction([open]).catch((e: unknown) => {
    // The deposit landed on its own, so unlike the one-transaction path the USDC is now in the basket.
    throw new UserFacingError(
      `${describeError(e)} Your ${amountUsd} USDC is in basket ${basketId}; withdraw it from the Funds window or open again.`,
    );
  });
  return { ...result, depositSignature: deposited.context.signature, openSignature: opened.context.signature };
}
