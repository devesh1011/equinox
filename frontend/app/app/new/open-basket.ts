/**
 * Open a basket from the connected wallet:
 * 1. Pick a basket: one of the owner's registered baskets that is empty, or a new id.
 * 2. For a new id, register its Phoenix trader account. The wallet signs as fee
 *    payer (about 0.0084 SOL rent) and Phoenix co-signs and sends.
 * 3. Deposit the USDC, then open every leg in one transaction.
 */
import {
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildOpenInstruction,
  fetchTraderView,
  getBasketAddress,
  getBasketTraderAccount,
  registerBasketTrader,
  type OpenLegInput,
  type PhoenixAccounts,
} from "@equinox/client";
import type { Address, TransactionSigner } from "@solana/kit";
import { currentTotalPnl } from "../baskets";
import type { AppClient } from "../providers";

const USDC_DECIMALS = 6;
const REGISTRATION_WAIT_MS = 60_000;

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

export type OpenedBasket = {
  basketId: bigint;
  /** Unix seconds, just before the deposit. */
  openedAt: number;
  /** The trader account's total P&L before this basket (non-zero only for a reused account). */
  pnlBaseline: number;
  registerSignature: string | null;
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
  const deposit = await client.sendTransaction([
    ...(await buildCreateTokenAccountsInstructions(ctx)),
    await buildDepositInstruction(ctx, usdcAmount),
  ]);
  const open = await client.sendTransaction([await buildOpenInstruction(ctx, orders)]);
  return {
    basketId,
    openedAt,
    pnlBaseline,
    registerSignature,
    depositSignature: deposit.context.signature,
    openSignature: open.context.signature,
  };
}
