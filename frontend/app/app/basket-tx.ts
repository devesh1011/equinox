/**
 * Transactions on an open basket, signed by the connected wallet. Each one is
 * a single transaction; the client plugin estimates its compute budget.
 */
import {
  buildClaimInstruction,
  buildCloseInstruction,
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildWithdrawInstruction,
  closeLeg,
  fetchOrderBook,
  midPrice,
  type Market,
  type PhoenixAccounts,
  type TraderPosition,
} from "@equinox/client";
import type { TransactionSigner } from "@solana/kit";
import type { AppClient } from "./providers";

/** Worst price move accepted when closing a leg, from the current mid. */
export const CLOSE_SLIPPAGE_BPS = 100;

type BasketTx = { client: AppClient; owner: TransactionSigner; phoenix: PhoenixAccounts; basketId: bigint };

const ctxOf = ({ owner, phoenix, basketId }: BasketTx) => ({ owner, basketId, phoenix });

async function send(client: AppClient, instructions: Parameters<AppClient["sendTransaction"]>[0]) {
  const result = await client.sendTransaction(instructions);
  return result.context.signature as string;
}

/** Close every position in one transaction, each at most CLOSE_SLIPPAGE_BPS from its current mid. */
export async function closeBasket(tx: BasketTx, positions: TraderPosition[], markets: Map<string, Market>) {
  const legs = await Promise.all(
    positions.map(async (p) => {
      const market = markets.get(p.symbol);
      if (!market) throw new Error(`${p.symbol} isn't a basket market any more.`);
      const mid = midPrice(await fetchOrderBook(p.symbol));
      if (mid === null) throw new Error(`${p.symbol} has no live price right now. Nothing was closed.`);
      return closeLeg(market, p.side, mid, CLOSE_SLIPPAGE_BPS);
    }),
  );
  return send(tx.client, [await buildCloseInstruction(ctxOf(tx), legs)]);
}

/** Withdraw `collateral` (base units) to the owner's wallet as USDC. */
export async function withdraw(tx: BasketTx, collateral: bigint) {
  return send(tx.client, [await buildWithdrawInstruction(ctxOf(tx), collateral)]);
}

/** Pay out whatever sits in the basket's own token accounts, such as a withdrawal Phoenix queued. */
export async function collect(tx: BasketTx) {
  return send(tx.client, [await buildClaimInstruction(ctxOf(tx))]);
}

/** Add USDC to the basket's margin. */
export async function addFunds(tx: BasketTx, amountUsd: number) {
  const ctx = ctxOf(tx);
  return send(tx.client, [
    ...(await buildCreateTokenAccountsInstructions(ctx)),
    await buildDepositInstruction(ctx, BigInt(Math.floor(amountUsd * 1e6))),
  ]);
}
