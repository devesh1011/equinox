// Devnet checks for the deployed program, using this client.
// Phoenix doesn't exist on devnet, so this covers the program's own
// instructions and checks only; trading is tested in LiteSVM.
//
//   bun scripts/devnet-check.ts            (uses ~/.config/solana/id.json, the upgrade authority)
//
// 1. initialize_config (once), with the upgrade authority as admin.
// 2. Expected failures, simulated so they cost nothing:
//    - initialize_config a second time
//    - set_paused signed by a wallet that isn't the admin
//    - close_basket with a basket address that isn't the owner's PDA
// 3. set_paused(true) then set_paused(false) by the admin, so the program ends unpaused.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  AccountRole,
  address,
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
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";

import {
  buildCloseBasketInstruction,
  fetchMaybeConfig,
  findConfigPda,
  getInitializeConfigInstructionAsync,
  getSetPausedInstructionAsync,
  type PhoenixAccounts,
} from "../src";

const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, "ws"));
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

const keypairPath = process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json");
const authority = await createKeyPairSignerFromBytes(
  new Uint8Array(JSON.parse(readFileSync(keypairPath, "utf8"))),
);
const stranger = await generateKeyPairSigner();

async function message(feePayer: TransactionSigner, instructions: Instruction[]) {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
}

async function send(label: string, instructions: Instruction[]) {
  const signed = await signTransactionMessageWithSigners(await message(authority, instructions));
  assertIsTransactionWithBlockhashLifetime(signed);
  await sendAndConfirm(signed, { commitment: "confirmed" });
  console.log(`ok   ${label}: ${getSignatureFromTransaction(signed)}`);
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
  if (!logs.includes(expected)) {
    throw new Error(`FAIL ${label}: failed, but without "${expected}":\n${logs}`);
  }
  console.log(`ok   ${label}: rejected (${expected})`);
}

const [configAddress] = await findConfigPda();
const existing = await fetchMaybeConfig(rpc, configAddress);
if (existing.exists) {
  console.log(`skip initialize_config: config ${configAddress} exists, admin ${existing.data.admin}`);
} else {
  await send("initialize_config", [
    await getInitializeConfigInstructionAsync({ authority, admin: authority.address }),
  ]);
}

await expectFailure(
  "initialize_config a second time",
  [await getInitializeConfigInstructionAsync({ authority, admin: authority.address })],
  "already in use",
);
await expectFailure(
  "set_paused by a non-admin",
  [await getSetPausedInstructionAsync({ admin: createNoopSigner(stranger.address), paused: true })],
  "NotAdmin",
);

// close_basket with a basket that isn't PDA(owner, basket_id). Anchor loads
// every account before checking seeds, so the token accounts must exist: real
// token accounts owned by `stranger`, with devnet USDC and wrapped SOL standing
// in for the USDC and collateral mints.
const DEVNET_USDC = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const WRAPPED_SOL = address("So11111111111111111111111111111111111111112");
const strangerAta = async (mint: Address) =>
  (await findAssociatedTokenPda({ owner: stranger.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
const [strangerUsdc, strangerCollateral] = await Promise.all([strangerAta(DEVNET_USDC), strangerAta(WRAPPED_SOL)]);
await send(
  "create token accounts for the wrong-basket check",
  [
    [strangerUsdc, DEVNET_USDC],
    [strangerCollateral, WRAPPED_SOL],
  ].map(([ata, mint]) =>
    getCreateAssociatedTokenIdempotentInstruction({ payer: authority, ata, owner: stranger.address, mint }),
  ),
);
const closeBasket = await buildCloseBasketInstruction({
  owner: createNoopSigner(authority.address),
  basketId: 0n,
  phoenix: { usdcMint: DEVNET_USDC, collateralMint: WRAPPED_SOL } as PhoenixAccounts,
});
// Accounts: owner, basket, basket_collateral, basket_usdc, usdc_mint, collateral_mint, token_program.
const wrongBasket = {
  ...closeBasket,
  accounts: closeBasket.accounts!.map((a, i) => {
    if (i === 1) return { address: stranger.address, role: AccountRole.READONLY };
    if (i === 2) return { address: strangerCollateral, role: AccountRole.WRITABLE };
    if (i === 3) return { address: strangerUsdc, role: AccountRole.WRITABLE };
    return a;
  }),
};
await expectFailure("close_basket with a wrong basket PDA", [wrongBasket], "ConstraintSeeds");

await send("set_paused(true)", [await getSetPausedInstructionAsync({ admin: authority, paused: true })]);
await send("set_paused(false)", [await getSetPausedInstructionAsync({ admin: authority, paused: false })]);

const final = await fetchMaybeConfig(rpc, configAddress);
if (!final.exists) throw new Error("config missing");
console.log(`config ${configAddress}: admin ${final.data.admin}, paused ${final.data.paused}`);
