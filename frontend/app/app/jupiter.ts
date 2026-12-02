/**
 * SOL to USDC swaps through Jupiter's Swap API (v2, order then execute).
 * Keyless access is rate limited to one request every two seconds per IP,
 * which is enough for a person swapping by hand. Jupiter lands the
 * transaction; the wallet only signs it.
 */
import {
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
  isTransactionModifyingSigner,
  type TransactionSigner,
} from "@solana/kit";

const API = "https://api.jup.ag/swap/v2";
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

type OrderResponse = {
  /** Base64 transaction; null without a taker, "" when the swap can't be built for this wallet. */
  transaction: string | null;
  requestId: string;
  outAmount: string;
  errorMessage?: string;
};

type ExecuteResponse = { status: "Success" | "Failed"; signature?: string; error?: string };

async function order(lamports: bigint, taker?: string): Promise<OrderResponse> {
  const params = new URLSearchParams({ inputMint: SOL_MINT, outputMint: USDC_MINT, amount: lamports.toString() });
  if (taker) params.set("taker", taker);
  const res = await fetch(`${API}/order?${params}`);
  if (res.status === 429) throw new Error("Jupiter is busy right now. Wait a few seconds and try again.");
  if (!res.ok) throw new Error(`Jupiter couldn't price this swap (HTTP ${res.status}).`);
  return res.json();
}

/** USDC (in dollars) that `lamports` of SOL would swap to right now. */
export async function quoteSolToUsdc(lamports: bigint): Promise<number> {
  const quote = await order(lamports);
  return Number(quote.outAmount) / 1e6;
}

/** Swap `lamports` of SOL to USDC in the signer's wallet. Returns the transaction signature. */
export async function swapSolToUsdc(signer: TransactionSigner, lamports: bigint): Promise<string> {
  if (!isTransactionModifyingSigner(signer)) {
    throw new Error("This wallet can't sign a transaction for Jupiter to send. Try Phantom, Solflare or Backpack.");
  }
  const o = await order(lamports, signer.address);
  if (!o.transaction) throw new Error(o.errorMessage ?? "Jupiter couldn't build this swap for your wallet.");

  const unsigned = getTransactionDecoder().decode(getBase64Encoder().encode(o.transaction));
  const [signed] = await signer.modifyAndSignTransactions([unsigned]);
  const signedTransaction = getBase64Decoder().decode(getTransactionEncoder().encode(signed));

  const res = await fetch(`${API}/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ signedTransaction, requestId: o.requestId }),
  });
  if (!res.ok) throw new Error(`Jupiter didn't accept the swap (HTTP ${res.status}). Nothing was swapped.`);
  const result: ExecuteResponse = await res.json();
  if (result.status !== "Success" || !result.signature) {
    throw new Error(result.error ? `The swap failed: ${result.error}` : "The swap failed. Nothing was swapped.");
  }
  return result.signature;
}
