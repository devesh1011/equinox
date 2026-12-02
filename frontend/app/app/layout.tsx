import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "../components/lp/logo";
import { AppNav, Nav, PageName } from "./app-nav";
import "./app.css";
import { FundsProvider } from "./funds";
import { getExchange } from "./markets";
import { Providers } from "./providers";
import { SetupChecklist } from "./setup-checklist";
import { WalletBar } from "./wallet-bar";

export const metadata: Metadata = {
  title: "Equinox app",
};

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { phoenix } = await getExchange();
  return (
    <Providers>
      <FundsProvider phoenix={phoenix}>
        <div className="app">
          <aside className="sidebar">
            <Link href="/" className="wordmark" aria-label="Equinox home">
              <Logo size={20} />
              Equinox
            </Link>
            <p className="sidebar-label">Menu</p>
            <Suspense fallback={<Nav path={null} />}>
              <AppNav />
            </Suspense>
            <SetupChecklist />
            <p className="sidebar-foot">Solana mainnet · trades on Phoenix</p>
          </aside>

          <div className="app-body">
            <header className="topbar">
              <Link href="/" className="wordmark topbar-mark" aria-label="Equinox home">
                <Logo size={20} />
              </Link>
              <Suspense fallback={null}>
                <PageName />
              </Suspense>
              <div className="topbar-end">
                <WalletBar />
              </div>
            </header>
            <main className="app-main">{children}</main>
          </div>

        </div>
      </FundsProvider>
    </Providers>
  );
}
