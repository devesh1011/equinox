// Create (or top up) Equinox's address lookup table on mainnet: Phoenix's shared
// accounts plus every basket market's orderbook and spline. With it, deposit
// and open fit in one transaction even at 6 legs.
//
//   bun scripts/mainnet-lookup-table.ts                 (create a new table)
//   TABLE=<address> bun scripts/mainnet-lookup-table.ts (add markets Phoenix listed since)
//
// The authority and payer is ~/.config/solana/id.json (or KEYPAIR).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { getExtendLookupTableInstruction } from "@solana-program/address-lookup-table";
import {
  address,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  fetchAddressesForLookupTables,
  getSignatureFromTransaction,
  sendAndConfirmTransactionFactory,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
} from "@solana/kit";

import {
  activeMarkets,
  buildLookupTableInstructions,
  buildTransactionMessage,
  fetchExchangeSnapshot,
  lookupTableAddresses,
  phoenixAccountsFromSnapshot,
} from "../src";

const RPC_URL = process.env.RPC_URL ?? "https://api.mainnet-beta.solana.com";
const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, "ws"));
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });
const EXTEND_CHUNK = 20;
const TABLE_LIMIT = 256;

const authority = await createKeyPairSignerFromBytes(
  new Uint8Array(
    JSON.parse(readFileSync(process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json"), "utf8")),
  ),
);

async function send(label: string, instructions: Instruction[]): Promise<void> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  const message = buildTransactionMessage({
    feePayer: authority,
    instructions,
    latestBlockhash,
    computeUnitLimit: 50_000,
    computeUnitPriceMicroLamports: 20_000n,
  });
  const signed = await signTransactionMessageWithSigners(message);
  assertIsTransactionWithBlockhashLifetime(signed);
  await sendAndConfirm(signed, { commitment: "confirmed" });
  console.log(`ok   ${label}: https://solscan.io/tx/${getSignatureFromTransaction(signed)}`);
}

const snapshot = await fetchExchangeSnapshot();
const phoenix = await phoenixAccountsFromSnapshot(snapshot);
const wanted = await lookupTableAddresses(phoenix, [...activeMarkets(snapshot).values()]);
if (wanted.length > TABLE_LIMIT) throw new Error(`${wanted.length} addresses won't fit in one table`);
console.log(`authority ${authority.address}, ${wanted.length} addresses`);

let table: Address;
if (process.env.TABLE) {
  table = address(process.env.TABLE);
  const existing = new Set((await fetchAddressesForLookupTables([table], rpc))[table] ?? []);
  const missing = wanted.filter((a) => !existing.has(a));
  console.log(`table ${table} has ${existing.size}; adding ${missing.length}`);
  if (existing.size + missing.length > TABLE_LIMIT) throw new Error("the table would go over 256 addresses");
  for (let i = 0; i < missing.length; i += EXTEND_CHUNK) {
    const chunk = missing.slice(i, i + EXTEND_CHUNK);
    await send(
      `extend ${i + chunk.length}/${missing.length}`,
      [getExtendLookupTableInstruction({ address: table, authority, payer: authority, addresses: chunk })],
    );
  }
} else {
  const recentSlot = await rpc.getSlot({ commitment: "finalized" }).send();
  const built = await buildLookupTableInstructions({ authority, payer: authority, recentSlot, addresses: wanted });
  table = built.lookupTable;
  console.log(`table ${table}`);
  for (const [i, batch] of built.batches.entries()) {
    await send(i === 0 ? "create + extend 1" : `extend ${i + 1}/${built.batches.length}`, batch);
  }
}

const final = (await fetchAddressesForLookupTables([table], rpc))[table] ?? [];
console.log(`\ndone: ${table} holds ${final.length} addresses`);
