// Assemble basket instructions into a v0 transaction message, optionally
// compressed with address lookup tables, and build the lookup table itself.
import {
  findAddressLookupTablePda,
  getCreateLookupTableInstruction,
  getExtendLookupTableInstruction,
} from "@solana-program/address-lookup-table";
import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction,
} from "@solana-program/compute-budget";
import { TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  address,
  appendTransactionMessageInstructions,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type AddressesByLookupTableAddress,
  type Blockhash,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  EMBER_PROGRAM_ADDRESS,
  HAWKEYE_PROGRAM_ADDRESS,
  PHOENIX_GLOBAL_CONFIGURATION_ADDRESS,
  PHOENIX_LOG_AUTHORITY_ADDRESS,
  PHOENIX_PROGRAM_ADDRESS,
} from "@ellipsis-labs/rise";

import { EQUINOX_CORE_PROGRAM_PROGRAM_ADDRESS, findConfigPda } from "./generated";
import type { Market, PhoenixAccounts } from "./phoenix";

/** Solana's per-transaction compute ceiling. Open and close with several legs need most of it. */
export const MAX_COMPUTE_UNITS = 1_400_000;

/** Solana's transaction size limit, in bytes. */
export const MAX_TRANSACTION_BYTES = 1232;

/**
 * Equinox's lookup table on mainnet: the addresses from `lookupTableAddresses`
 * for every basket market (221 on 2026-12-03). Created and topped up with
 * scripts/mainnet-lookup-table.ts; the deploy wallet is its authority.
 */
export const EQUINOX_LOOKUP_TABLE = address("H3NbDmRXnAU6AWDuv8m1onrgRbdobuiE6P1H8eUxmTS6");

export interface BuildMessageInput {
  feePayer: TransactionSigner;
  instructions: Instruction[];
  latestBlockhash: { blockhash: Blockhash; lastValidBlockHeight: bigint };
  computeUnitLimit?: number;
  /** Priority fee, in micro-lamports per compute unit. */
  computeUnitPriceMicroLamports?: bigint;
  lookupTables?: AddressesByLookupTableAddress;
}

export function buildTransactionMessage(input: BuildMessageInput) {
  const budget: Instruction[] = [
    getSetComputeUnitLimitInstruction({ units: input.computeUnitLimit ?? MAX_COMPUTE_UNITS }),
  ];
  if (input.computeUnitPriceMicroLamports) {
    budget.push(
      getSetComputeUnitPriceInstruction({ microLamports: input.computeUnitPriceMicroLamports }),
    );
  }
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(input.feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(input.latestBlockhash, m),
    (m) => appendTransactionMessageInstructions([...budget, ...input.instructions], m),
  );
  return input.lookupTables
    ? compressTransactionMessageUsingAddressLookupTables(message, input.lookupTables)
    : message;
}

/**
 * Accounts every basket transaction shares, plus each market's orderbook and
 * spline. Putting them in one lookup table keeps a 6-leg open well under the
 * transaction size limit.
 */
export async function lookupTableAddresses(
  phoenix: PhoenixAccounts,
  markets: Market[],
  programAddress: Address = EQUINOX_CORE_PROGRAM_PROGRAM_ADDRESS,
): Promise<Address[]> {
  const [config] = await findConfigPda({ programAddress });
  const all = [
    programAddress,
    config,
    PHOENIX_PROGRAM_ADDRESS,
    PHOENIX_LOG_AUTHORITY_ADDRESS,
    PHOENIX_GLOBAL_CONFIGURATION_ADDRESS,
    EMBER_PROGRAM_ADDRESS,
    HAWKEYE_PROGRAM_ADDRESS,
    TOKEN_PROGRAM_ADDRESS,
    phoenix.usdcMint,
    phoenix.collateralMint,
    phoenix.emberState,
    phoenix.emberVault,
    phoenix.globalVault,
    phoenix.perpAssetMap,
    phoenix.withdrawQueue,
    ...phoenix.globalTraderIndex,
    ...phoenix.activeTraderBuffer,
    ...markets.flatMap((m) => [m.orderbook, m.spline]),
  ];
  return [...new Set(all)];
}

/** Lookup table extensions carry at most this many addresses each. */
const EXTEND_CHUNK = 20;

/**
 * Instructions to create a lookup table and fill it with `addresses`. Send the
 * first batch (create + first extend), then each later batch in its own
 * transaction. The table is usable one slot after its last extension.
 */
export async function buildLookupTableInstructions(input: {
  authority: TransactionSigner;
  payer: TransactionSigner;
  recentSlot: bigint;
  addresses: Address[];
}): Promise<{ lookupTable: Address; batches: Instruction[][] }> {
  const [lookupTable, bump] = await findAddressLookupTablePda({
    authority: input.authority.address,
    recentSlot: input.recentSlot,
  });
  const extend = (addresses: Address[]) =>
    getExtendLookupTableInstruction({
      address: lookupTable,
      authority: input.authority,
      payer: input.payer,
      addresses,
    });
  const chunks: Address[][] = [];
  for (let i = 0; i < input.addresses.length; i += EXTEND_CHUNK) {
    chunks.push(input.addresses.slice(i, i + EXTEND_CHUNK));
  }
  const create = getCreateLookupTableInstruction({
    address: [lookupTable, bump],
    authority: input.authority,
    payer: input.payer,
    recentSlot: input.recentSlot,
  });
  const batches = chunks.map((chunk, i) => (i === 0 ? [create, extend(chunk)] : [extend(chunk)]));
  return { lookupTable, batches: batches.length > 0 ? batches : [[create]] };
}
