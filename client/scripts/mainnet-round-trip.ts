// Mainnet round trip for one basket, with real money at the smallest useful size:
//   register -> deposit $5 -> open long SOL + short ETH (about $3 each)
//   -> close -> withdraw everything -> close the basket's token accounts.
//
//   bun scripts/mainnet-round-trip.ts                       (new basket, every step)
//   BASKET_ID=0 FROM=close bun scripts/mainnet-round-trip.ts (resume an existing basket)
//   BASKET_ID=0 FROM=deposit TO=open bun scripts/mainnet-round-trip.ts (leave a basket open)
//
// The owner, and the fee payer for registration, is ~/.config/solana/id.json
// (or KEYPAIR). It stops at the first failure and prints how to resume.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  getSignatureFromTransaction,
  sendAndConfirmTransactionFactory,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
} from "@solana/kit";

import {
  activeMarkets,
  buildCloseBasketInstruction,
  buildCloseInstruction,
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildOpenInstruction,
  buildTransactionMessage,
  buildWithdrawInstruction,
  closeLeg,
  fetchExchangeSnapshot,
  fetchOrderBook,
  fetchTraderView,
  getBasketAddress,
  getBasketAddresses,
  getBasketTraderAccount,
  marketTermsFromSnapshot,
  midPrice,
  phoenixAccountsFromSnapshot,
  planBasket,
  registerBasketTrader,
  type BasketContext,
  type Side,
} from "../src";

const STEPS = ["register", "deposit", "open", "close", "withdraw", "close_basket"] as const;
type Step = (typeof STEPS)[number];

const DEPOSIT_USDC = 5;
const LEVERAGE = 1.2;
const SLIPPAGE_BPS = 50;
const CLOSE_SLIPPAGE_BPS = 100;
const LEGS: { symbol: string; side: Side; weight: number }[] = [
  { symbol: "SOL", side: "long", weight: 50 },
  { symbol: "ETH", side: "short", weight: 50 },
];

const RPC_URL = process.env.RPC_URL ?? "https://api.mainnet-beta.solana.com";
const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, "ws"));
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });
const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const owner = await createKeyPairSignerFromBytes(
  new Uint8Array(
    JSON.parse(readFileSync(process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json"), "utf8")),
  ),
);

const exists = async (a: Address) => (await rpc.getAccountInfo(a, { encoding: "base64" }).send()).value !== null;

async function nextBasketId(): Promise<bigint> {
  for (let id = 0n; ; id++) {
    if (!(await exists(await getBasketTraderAccount(await getBasketAddress(owner.address, id))))) return id;
  }
}

async function send(label: string, instructions: Instruction[]): Promise<string> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  const message = buildTransactionMessage({
    feePayer: owner,
    instructions,
    latestBlockhash,
    computeUnitLimit: 600_000,
    computeUnitPriceMicroLamports: 20_000n,
  });
  const signed = await signTransactionMessageWithSigners(message);
  assertIsTransactionWithBlockhashLifetime(signed);
  await sendAndConfirm(signed, { commitment: "confirmed" });
  const sig = getSignatureFromTransaction(signed);
  console.log(`ok   ${label}: ${solscan(sig)}`);
  return sig;
}

async function usdcBalance(): Promise<bigint> {
  const [ata] = await findAssociatedTokenPda({
    owner: owner.address,
    mint: phoenix.usdcMint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return BigInt((await rpc.getTokenAccountBalance(ata).send()).value.amount);
}

const usd = (base: bigint) => (Number(base) / 1e6).toFixed(6);

// Phoenix accounts and the two markets.
const snapshot = await fetchExchangeSnapshot();
const phoenix = await phoenixAccountsFromSnapshot(snapshot);
const markets = activeMarkets(snapshot);
const legMarket = (symbol: string) => {
  const market = markets.get(symbol);
  if (!market) throw new Error(`${symbol} isn't a basket market`);
  return market;
};

const basketId = process.env.BASKET_ID ? BigInt(process.env.BASKET_ID) : await nextBasketId();
const from: Step = (process.env.FROM as Step | undefined) ?? "register";
const to: Step = (process.env.TO as Step | undefined) ?? "close_basket";
if (!STEPS.includes(from) || !STEPS.includes(to)) throw new Error(`FROM and TO must be among ${STEPS.join(", ")}`);
const ctx: BasketContext = { owner, basketId, phoenix };
const addresses = await getBasketAddresses(ctx);
const run = (step: Step) => STEPS.indexOf(step) >= STEPS.indexOf(from) && STEPS.indexOf(step) <= STEPS.indexOf(to);

const solBefore = (await rpc.getBalance(owner.address).send()).value;
const usdcBefore = await usdcBalance();
console.log(`owner ${owner.address}`);
console.log(`basket ${basketId}: ${addresses.basket}, trader ${addresses.traderAccount}`);
console.log(`start: ${usd(usdcBefore)} USDC, ${Number(solBefore) / 1e9} SOL, from step "${from}"\n`);

let step: Step = from;
try {
  step = "register";
  if (run(step)) {
    if (await exists(addresses.traderAccount)) {
      console.log("skip register: trader account exists");
    } else {
      const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: "finalized" }).send();
      const reg = await registerBasketTrader({ basket: addresses.basket, feePayer: owner, latestBlockhash });
      console.log(`ok   register: ${solscan(reg.signature)}`);
      for (let i = 0; i < 30 && !(await exists(addresses.traderAccount)); i++) await sleep(2000);
      if (!(await exists(addresses.traderAccount))) throw new Error("trader account didn't appear after 60s");
    }
  }

  step = "deposit";
  if (run(step)) {
    await send(`deposit $${DEPOSIT_USDC}`, [
      ...(await buildCreateTokenAccountsInstructions(ctx)),
      await buildDepositInstruction(ctx, BigInt(DEPOSIT_USDC * 1e6)),
    ]);
    const v = await fetchTraderView(addresses.traderAccount);
    console.log(`     trader collateral ${usd(v.collateral)}, withdrawable ${usd(v.withdrawable)}, locked ${usd(v.lockedDepositRemaining)}`);
  }

  step = "open";
  if (run(step)) {
    const legs = await Promise.all(
      LEGS.map(async (l) => ({
        market: legMarket(l.symbol),
        terms: marketTermsFromSnapshot(snapshot.markets.find((m) => m.symbol === l.symbol)!),
        side: l.side,
        weight: l.weight,
        book: await fetchOrderBook(l.symbol),
      })),
    );
    const plan = planBasket({ amountUsd: DEPOSIT_USDC, leverage: LEVERAGE, slippageBps: SLIPPAGE_BPS, legs });
    for (const l of plan.legs) {
      console.log(`     ${l.side} ${l.symbol}: ${l.numBaseLots} lots, ~$${l.notionalUsd.toFixed(2)} at ~${l.fillPrice}, issue ${l.issue}`);
    }
    if (!plan.orders) throw new Error("plan has a leg issue; nothing sent");
    await send(`open ${LEGS.map((l) => `${l.side} ${l.symbol}`).join(" + ")}`, [await buildOpenInstruction(ctx, plan.orders)]);
    const v = await fetchTraderView(addresses.traderAccount);
    console.log(`     positions ${v.positions.length}, risk ${v.riskState}`);
  }

  step = "close";
  if (run(step)) {
    const legs = await Promise.all(
      LEGS.map(async (l) => {
        const mid = midPrice(await fetchOrderBook(l.symbol));
        if (mid === null) throw new Error(`${l.symbol} has no price`);
        return closeLeg(legMarket(l.symbol), l.side, mid, CLOSE_SLIPPAGE_BPS);
      }),
    );
    await send("close", [await buildCloseInstruction(ctx, legs)]);
    const v = await fetchTraderView(addresses.traderAccount);
    console.log(`     positions ${v.positions.length}, withdrawable ${usd(v.withdrawable)}`);
  }

  step = "withdraw";
  if (run(step)) {
    let v = await fetchTraderView(addresses.traderAccount);
    for (let i = 0; i < 30 && v.lockedDepositRemaining > 0n; i++) {
      console.log(`     waiting: ${usd(v.lockedDepositRemaining)} still locked after deposit`);
      await sleep(5000);
      v = await fetchTraderView(addresses.traderAccount);
    }
    if (v.withdrawable === 0n) throw new Error("nothing withdrawable");
    await send(`withdraw ${usd(v.withdrawable)}`, [await buildWithdrawInstruction(ctx, v.withdrawable)]);
    const after = await fetchTraderView(addresses.traderAccount);
    console.log(`     trader collateral left ${usd(after.collateral)}`);
  }

  step = "close_basket";
  if (run(step)) {
    const [collateral, usdc] = await Promise.all(
      [addresses.basketCollateral, addresses.basketUsdc].map(async (a) =>
        BigInt((await rpc.getTokenAccountBalance(a).send()).value.amount),
      ),
    );
    if (collateral > 0n || usdc > 0n) {
      console.log(`skip close_basket: basket still holds ${usd(collateral)} collateral, ${usd(usdc)} USDC (a queued withdrawal; run claim later)`);
    } else {
      await send("close_basket", [await buildCloseBasketInstruction(ctx)]);
    }
  }
} catch (e) {
  const err = e as Error & { context?: { logs?: string[] }; cause?: { context?: { logs?: string[] } } };
  console.error(`\nFAIL at ${step}: ${err.message}`);
  const logs = err.context?.logs ?? err.cause?.context?.logs;
  if (logs) console.error(logs.join("\n"));
  console.error(`\nresume: BASKET_ID=${basketId} FROM=${step} bun scripts/mainnet-round-trip.ts`);
  process.exitCode = 1;
}

const solAfter = (await rpc.getBalance(owner.address).send()).value;
const usdcAfter = await usdcBalance();
console.log(`\nend: ${usd(usdcAfter)} USDC (${usd(usdcAfter - usdcBefore)}), ${Number(solAfter) / 1e9} SOL (${(Number(solAfter - solBefore) / 1e9).toFixed(6)})`);
