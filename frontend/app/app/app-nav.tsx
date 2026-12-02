"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useOpenFunds } from "./funds";

const icon = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    {d}
  </svg>
);

const LINKS = [
  {
    href: "/app/explore",
    label: "Explore",
    match: (p: string) => p.startsWith("/app/explore"),
    icon: icon(
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M15 9l-1.8 4.2L9 15l1.8-4.2z" strokeLinejoin="round" />
      </>,
    ),
  },
  {
    href: "/app",
    label: "Portfolio",
    match: (p: string) => p === "/app" || p.startsWith("/app/basket"),
    icon: icon(
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
      </>,
    ),
  },
  {
    href: "/app/new",
    label: "New basket",
    match: (p: string) => p.startsWith("/app/new"),
    icon: icon(
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <path d="M12 8v8M8 12h8" strokeLinecap="round" />
      </>,
    ),
  },
];

/**
 * The app's navigation: a sidebar on wide screens, a bottom tab bar on phones.
 * On a basket page the path isn't known while prerendering, so the layout wraps
 * this in Suspense with `<Nav path={null} />` as the fallback: same items, none marked.
 */
export function AppNav() {
  return <Nav path={usePathname()} />;
}

export function Nav({ path }: { path: string | null }) {
  const openFunds = useOpenFunds();
  return (
    <nav aria-label="App" className="side-nav">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={path !== null && l.match(path) ? "page" : undefined}>
          {l.icon}
          <span>{l.label}</span>
        </Link>
      ))}
      <button type="button" onClick={() => openFunds()}>
        {icon(
          <>
            <rect x="3" y="6" width="18" height="14" rx="3.5" />
            <path d="M3 10h18M16.5 15h1" strokeLinecap="round" />
            <path d="M6 6l9.5-2.6a1.5 1.5 0 0 1 1.9 1.1L17.8 6" />
          </>,
        )}
        <span>Funds</span>
      </button>
    </nav>
  );
}

/** The current page's name for the top bar; a basket page shows where it sits under Portfolio. */
export function PageName() {
  const path = usePathname();
  if (path.startsWith("/app/basket")) {
    return (
      <p className="topbar-title">
        <Link href="/app">Portfolio</Link> / Basket
      </p>
    );
  }
  const name = path.startsWith("/app/new") ? "New basket" : path.startsWith("/app/explore") ? "Explore" : "Portfolio";
  return <p className="topbar-title">{name}</p>;
}
