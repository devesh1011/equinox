// Mainnet setup for the deployed program, using this client.
//
//   RPC_URL=<mainnet rpc> bun scripts/mainnet-init.ts   (uses ~/.config/solana/id.json, the upgrade authority)
//
// 1. initialize_config (once), with the upgrade authority as admin.
// 2. Expected failures, simulated without signatures so they cost nothing:
//    - initialize_config a second time
//    - set_paused signed by a wallet that isn't the admin
// It sends one transaction at most (the first run's initialize_config).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  compileTransaction,
  createKeyPairSignerFromBytes,
  createNoopSigner,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";

import { fetchMaybeConfig, findConfigPda, getInitializeConfigInstructionAsync, getSetPausedInstructionAsync } from "../src";

const RPC_URL = process.env.RPC_URL ?? "https://api.mainnet-beta.solana.com";
const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, "ws"));
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

const keypairPath = process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json");
const authority = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(keypairPath, "utf8"))));

async function message(feePayer: TransactionSigner, instructions: Instruction[]) {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
}

/** Simulate without signatures; the transaction must fail with `expected` in its logs. */
async function expectFailure(label: string, instructions: Instruction[], expected: string) {
  const tx = compileTransaction(await message(createNoopSigner(authority.address), instructions));
  const { value } = await rpc
    .simulateTransaction(getBase64EncodedWireTransaction(tx), {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
    })
    .send();
  const logs = (value.logs ?? []).join("\n");
  if (!value.err) throw new Error(`FAIL ${label}: expected a failure, but it succeeded`);
  if (!logs.includes(expected)) throw new Error(`FAIL ${label}: failed, but without "${expected}":\n${logs}`);
  console.log(`ok   ${label}: rejected (${expected})`);
}

const [configAddress] = await findConfigPda();
const existing = await fetchMaybeConfig(rpc, configAddress);
if (existing.exists) {
  console.log(`skip initialize_config: config ${configAddress} exists, admin ${existing.data.admin}`);
} else {
  const signed = await signTransactionMessageWithSigners(
    await message(authority, [await getInitializeConfigInstructionAsync({ authority, admin: authority.address })]),
  );
  assertIsTransactionWithBlockhashLifetime(signed);
  await sendAndConfirm(signed, { commitment: "confirmed" });
  console.log(`ok   initialize_config: ${getSignatureFromTransaction(signed)}`);
}

await expectFailure(
  "initialize_config a second time",
  [await getInitializeConfigInstructionAsync({ authority, admin: authority.address })],
  "already in use",
);
const stranger = await generateKeyPairSigner();
await expectFailure(
  "set_paused by a non-admin",
  [await getSetPausedInstructionAsync({ admin: createNoopSigner(stranger.address), paused: true })],
  "NotAdmin",
);

const final = await fetchMaybeConfig(rpc, configAddress);
if (!final.exists) throw new Error("config missing");
console.log(`config ${configAddress}: admin ${final.data.admin}, paused ${final.data.paused}`);
