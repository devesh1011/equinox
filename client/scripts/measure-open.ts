// Measure whether deposit + open fit in one transaction, without sending anything.
// Builds the transactions for an existing basket, prints their size, and
// simulates them on mainnet (sigVerify off) for compute units.
//
//   BASKET_ID=0 bun scripts/measure-open.ts
//   BASKET_ID=0 TABLE=<lookup table> bun scripts/measure-open.ts (simulate through the real table)
//
// The owner is ~/.config/solana/id.json (or KEYPAIR). It needs the USDC in its
// wallet for the simulation to get past the deposit; nothing is spent.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  address,
  compileTransaction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  getTransactionEncoder,
  type Address,
  type Instruction,
} from "@solana/kit";

import {
  activeMarkets,
  buildCreateTokenAccountsInstructions,
  buildDepositInstruction,
  buildOpenInstruction,
  buildTransactionMessage,
  fetchExchangeSnapshot,
  fetchOrderBook,
  lookupTableAddresses,
  marketTermsFromSnapshot,
  phoenixAccountsFromSnapshot,
  planBasket,
  type BasketContext,
  type Side,
} from "../src";

const RPC_URL = process.env.RPC_URL ?? "https://api.mainnet-beta.solana.com";
const rpc = createSolanaRpc(RPC_URL);
const MAX_TX_BYTES = 1232;
const DEPOSIT_USDC = 10;
const LEVERAGE = Number(process.env.LEVERAGE ?? "2");

const BASKETS: { symbol: string; side: Side }[][] = [
  [
    { symbol: "SOL", side: "long" },
    { symbol: "ETH", side: "short" },
  ],
  [
    { symbol: "BTC", side: "long" },
    { symbol: "ETH", side: "short" },
    { symbol: "SOL", side: "long" },
    { symbol: "HYPE", side: "short" },
  ],
  [
    { symbol: "BTC", side: "long" },
    { symbol: "ETH", side: "short" },
    { symbol: "SOL", side: "long" },
    { symbol: "HYPE", side: "short" },
    { symbol: "DOGE", side: "long" },
    { symbol: "XRP", side: "short" },
  ],
];

const owner = await createKeyPairSignerFromBytes(
  new Uint8Array(
    JSON.parse(readFileSync(process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json"), "utf8")),
  ),
);
const snapshot = await fetchExchangeSnapshot();
const phoenix = await phoenixAccountsFromSnapshot(snapshot);
const markets = activeMarkets(snapshot);
const ctx: BasketContext = { owner, basketId: BigInt(process.env.BASKET_ID ?? "0"), phoenix };
const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
const realTable = process.env.TABLE ? address(process.env.TABLE) : null;
const realTables = realTable ? await fetchAddressesForLookupTables([realTable], rpc) : undefined;

function compile(instructions: Instruction[], lookupTables?: Record<Address, Address[]>) {
  const message = buildTransactionMessage({
    feePayer: owner,
    instructions,
    latestBlockhash,
    computeUnitPriceMicroLamports: 20_000n,
    lookupTables,
  });
  const tx = compileTransaction(message);
  return { tx, bytes: getTransactionEncoder().encode(tx).length };
}

async function simulate(instructions: Instruction[], lookupTables?: Record<Address, Address[]>): Promise<string> {
  const { tx, bytes } = compile(instructions, lookupTables);
  if (bytes > MAX_TX_BYTES) return "too large to simulate";
  const { value } = await rpc
    .simulateTransaction(getBase64EncodedWireTransaction(tx), {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
    })
    .send();
  const status = value.err ? `FAILED ${JSON.stringify(value.err, (_, v) => (typeof v === "bigint" ? `${v}` : v))}` : "ok";
  if (value.err) console.log((value.logs ?? []).slice(-8).join("\n"));
  return `${value.unitsConsumed} CU, ${status}`;
}

const setup = [
  ...(await buildCreateTokenAccountsInstructions(ctx)),
  await buildDepositInstruction(ctx, BigInt(DEPOSIT_USDC * 1e6)),
];
console.log(`owner ${owner.address}, basket ${ctx.basketId}`);
console.log(`deposit alone: ${compile(setup).bytes} bytes, ${await simulate(setup)}\n`);

for (const legs of BASKETS) {
  const weight = 100 / legs.length;
  const planned = await Promise.all(
    legs.map(async (l) => {
      const market = markets.get(l.symbol)!;
      const raw = snapshot.markets.find((m) => m.symbol === l.symbol)!;
      return {
        market,
        terms: marketTermsFromSnapshot(raw),
        side: l.side,
        weight,
        book: await fetchOrderBook(l.symbol),
      };
    }),
  );
  const plan = planBasket({ amountUsd: DEPOSIT_USDC, leverage: LEVERAGE, slippageBps: 50, legs: planned });
  if (!plan.orders) {
    console.log(`${legs.length} legs: plan failed`, plan.legs.map((l) => l.issue));
    continue;
  }
  const open = await buildOpenInstruction(ctx, plan.orders);
  const both = [...setup, open];
  const table = address("11111111111111111111111111111111"); // placeholder: only the size matters
  const tableAddresses = await lookupTableAddresses(
    phoenix,
    legs.map((l) => markets.get(l.symbol)!),
  );
  const withTable = compile(both, { [table]: tableAddresses });
  console.log(`${legs.length} legs (${legs.map((l) => l.symbol).join(", ")}):`);
  console.log(`  open alone:        ${compile([open]).bytes} bytes, ${await simulate([open])}`);
  console.log(`  deposit + open:    ${compile(both).bytes} bytes, ${await simulate(both)}`);
  console.log(`  with lookup table: ${withTable.bytes} bytes (limit ${MAX_TX_BYTES})`);
  if (realTables) {
    console.log(`  through ${realTable}: ${compile(both, realTables).bytes} bytes, ${await simulate(both, realTables)}`);
  }
  console.log("");
}
