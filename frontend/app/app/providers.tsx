"use client";

/**
 * Solana for the app: one Kit client with Wallet Standard wallets (Phantom,
 * Solflare, Backpack and others are discovered automatically) and an RPC
 * connection, plus the connected wallet's USDC balance.
 */
import {
  findAssociatedTokenPda,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { address, createClient, type Address } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { walletSigner, type WalletSigner } from "@solana/kit-plugin-wallet";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { ClientProvider } from "@solana/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

/**
 * Phoenix runs on mainnet only, so the app does too. Set
 * NEXT_PUBLIC_SOLANA_RPC_URL to a dedicated RPC. The fallback is a free public
 * RPC that accepts browser requests; api.mainnet-beta.solana.com answers 403 to
 * any request from a web page (checked 2026-12-02).
 */
const rpcUrl =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://solana-rpc.publicnode.com";

const USDC_MINT = address("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const BALANCE_REFRESH_MS = 20_000;

export const client = createClient()
  .use(walletSigner({ chain: "solana:mainnet" }))
  .use(solanaRpc({ rpcUrl }));

export type AppClient = Awaited<typeof client>;

export type Account = {
  address: Address;
  /** Null for a wallet that can't sign transactions. */
  signer: WalletSigner | null;
  walletName: string;
  /** USDC in the wallet; null until loaded. */
  usdc: number | null;
  /** True while the balance can't be loaded (it keeps retrying). */
  usdcFailed: boolean;
  /** SOL in the wallet, for network fees and account deposits; null until loaded. */
  sol: number | null;
  refresh: () => void;
};

const AccountContext = createContext<Account | null>(null);

/** The connected wallet, or null when none is connected. */
export const useAccount = () => useContext(AccountContext);

async function usdcBalance(owner: Address): Promise<number> {
  const [ata] = await findAssociatedTokenPda({
    owner,
    mint: USDC_MINT,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  // One getAccountInfo call; some public RPCs block getTokenAccountBalance.
  const { value } = await client.rpc
    .getAccountInfo(ata, { encoding: "jsonParsed" })
    .send();
  if (!value) return 0; // no USDC account yet
  const data = value.data as {
    parsed?: { info?: { tokenAmount?: { uiAmountString?: string } } };
  };
  return Number(data.parsed?.info?.tokenAmount?.uiAmountString ?? "0");
}

async function balances(
  owner: Address,
): Promise<{ usdc: number; sol: number }> {
  const [usdc, { value: lamports }] = await Promise.all([
    usdcBalance(owner),
    client.rpc.getBalance(owner).send(),
  ]);
  return { usdc, sol: Number(lamports) / 1e9 };
}

function AccountProvider({ children }: { children: ReactNode }) {
  const connected = useConnectedWallet(client);
  const owner = connected ? address(connected.account.address) : null;
  const [usdc, setUsdc] = useState<{
    owner: Address;
    amount: number | null;
    sol: number | null;
    failed: boolean;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    const load = () =>
      balances(owner)
        .then(
          (b) =>
            !cancelled &&
            setUsdc({ owner, amount: b.usdc, sol: b.sol, failed: false }),
        )
        // Keep the last balance and retry on the next refresh, but say so if there's none yet.
        .catch(
          () =>
            !cancelled &&
            setUsdc((prev) =>
              prev?.owner === owner
                ? { ...prev, failed: true }
                : { owner, amount: null, sol: null, failed: true },
            ),
        );
    load();
    const timer = setInterval(load, BALANCE_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [owner, tick]);

  const account: Account | null =
    connected && owner
      ? {
          address: owner,
          signer: connected.signer,
          walletName: connected.wallet.name,
          usdc: usdc?.owner === owner ? usdc.amount : null,
          usdcFailed:
            usdc?.owner === owner && usdc.failed && usdc.amount === null,
          sol: usdc?.owner === owner ? usdc.sol : null,
          refresh,
        }
      : null;
  return (
    <AccountContext.Provider value={account}>
      {children}
    </AccountContext.Provider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ClientProvider client={client}>
      <AccountProvider>{children}</AccountProvider>
    </ClientProvider>
  );
}
