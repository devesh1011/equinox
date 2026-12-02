// Register a basket's Phoenix trader account through Phoenix's onboarding API,
// and read a trader's state back. The basket's owner pays the account's rent
// (about 0.0084 SOL) and signs as fee payer; the basket PDA never signs.
//
// Flow (Phoenix's builder onboarding): `build-register-ixs` returns the
// register and onboard instructions, the fee payer signs without sending, and
// `send-register-ixs` adds Phoenix's onboarder signature, simulates and sends.
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";

import { getBasketTraderAccount } from "./basket";
import { PHOENIX_API_URL } from "./phoenix";

/** A basket holds at most 6 legs, so the smallest position count Phoenix allows is plenty. */
export const BASKET_MAX_POSITIONS = 32;

type ApiInstruction = {
  programId: string;
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: number[];
};

function toInstruction(ix: ApiInstruction): Instruction {
  return {
    programAddress: address(ix.programId),
    accounts: ix.keys.map((k) => ({
      address: address(k.pubkey),
      role: k.isSigner
        ? k.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : k.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: Uint8Array.from(ix.data),
  };
}

async function post<T>(fetchImpl: typeof fetch, url: string, body: unknown): Promise<T> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Phoenix ${new URL(url).pathname}: HTTP ${response.status} ${text}`);
  return JSON.parse(text) as T;
}

export interface RegisterBasketInput {
  /** The basket PDA, which becomes the trader authority. */
  basket: Address;
  /**
   * Pays the trader account's rent and the transaction fee: the owner's wallet
   * or a local keypair. It must be able to sign without sending, because
   * Phoenix adds its own signature and sends.
   */
  feePayer: TransactionSigner;
  latestBlockhash: { blockhash: Blockhash; lastValidBlockHeight: bigint };
  apiUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface RegisteredBasket {
  signature: string;
  traderAccount: Address;
}

/** Register and onboard the basket's Phoenix trader account (portfolio 0, cross subaccount 0). */
export async function registerBasketTrader(input: RegisterBasketInput): Promise<RegisteredBasket> {
  const apiUrl = input.apiUrl ?? PHOENIX_API_URL;
  const fetchImpl = input.fetchImpl ?? fetch;
  const request = {
    traderAuthority: input.basket,
    txFeePayer: input.feePayer.address,
    maxPositions: BASKET_MAX_POSITIONS,
  };
  const built = await post<{ instructions: ApiInstruction[]; traderPda: string }>(
    fetchImpl,
    `${apiUrl}/v1/exchange/build-register-ixs`,
    request,
  );
  const traderAccount = await getBasketTraderAccount(input.basket);
  if (built.traderPda !== traderAccount) {
    throw new Error(`Phoenix returned trader ${built.traderPda}, expected ${traderAccount}`);
  }

  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(input.feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(input.latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(built.instructions.map(toInstruction), m),
  );
  // Phoenix's onboarder signature stays empty; Phoenix adds it.
  const signed = await partiallySignTransactionMessageWithSigners(message);
  const sent = await post<{ signature: string; traderPda: string }>(
    fetchImpl,
    `${apiUrl}/v1/exchange/send-register-ixs`,
    {
      ...request,
      transaction: getBase64EncodedWireTransaction(signed),
      traderPdaIndex: 0,
      traderSubaccountIndex: 0,
    },
  );
  return { signature: sent.signature, traderAccount };
}
