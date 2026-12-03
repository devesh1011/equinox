"use client";

import { useConnect, useDisconnect, useWallets, useWalletStatus } from "@solana/kit-plugin-wallet/react";
import { useSyncExternalStore } from "react";
import { client, useAccount } from "./providers";
import { usd } from "./data";
import { useOpenFunds } from "./funds";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const noop = () => () => {};

/**
 * The wallet plugin reports "pending" on the server but the real status in the
 * browser, so wallet UI renders only after hydration; until then, a plain button.
 */
export function WalletBar() {
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return hydrated ? (
    <WalletControls />
  ) : (
    <button type="button" className="btn btn-light btn-sm">
      Connect wallet
    </button>
  );
}

function WalletControls() {
  const account = useAccount();
  const status = useWalletStatus(client);
  const wallets = useWallets(client);
  const connect = useConnect(client);
  const disconnect = useDisconnect(client);
  const error = connect.error ?? disconnect.error;
  const busy = connect.isRunning || status === "connecting" || status === "reconnecting" || status === "pending";
  const openFunds = useOpenFunds();
  const hide = () => document.getElementById("wallet")?.hidePopover();

  return (
    <>
      {account ? (
        <button
          type="button"
          className="app-balance"
          onClick={() => openFunds()}
          aria-label="Funds: deposit, swap or withdraw"
        >
          <span className="app-balance-label">Balance</span>{" "}
          {account.usdc === null
            ? account.usdcFailed
              ? "Unavailable"
              : "…"
            : `${usd(account.usdc, { cents: true })} USDC`}
        </button>
      ) : null}
      <button type="button" className="btn btn-light btn-sm" popoverTarget="wallet" disabled={busy && !account}>
        {account ? short(account.address) : busy ? "Connecting…" : "Connect wallet"}
      </button>

      <div id="wallet" popover="auto" className="app-popover">
        {account ? (
          <>
            <p className="app-popover-title">{account.walletName}</p>
            <p className="wallet-address">{account.address}</p>
            {account.signer ? null : (
              <p>This wallet can&apos;t sign transactions, so baskets can&apos;t open from it.</p>
            )}
            <div className="wallet-actions">
              <button
                type="button"
                className="btn btn-light btn-sm"
                onClick={() => {
                  hide();
                  openFunds();
                }}
              >
                Add funds
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  void disconnect.dispatch();
                  hide();
                }}
              >
                Disconnect
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="app-popover-title">Connect a wallet</p>
            {wallets.length === 0 ? (
              <p>No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, then reload.</p>
            ) : (
              <ul className="wallet-list">
                {wallets.map((w) => (
                  <li key={w.name}>
                    <button
                      type="button"
                      className="wallet-option"
                      disabled={busy}
                      onClick={() => {
                        void connect.dispatch(w);
                        hide();
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URIs */}
                      <img src={w.icon} alt="" width={24} height={24} />
                      {w.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {error ? <p className="wallet-error">{error instanceof Error ? error.message : String(error)}</p> : null}
      </div>
    </>
  );
}
