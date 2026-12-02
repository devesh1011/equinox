# Equinox client

TypeScript library that builds the transactions for one Equinox basket on Phoenix. Built on `@solana/kit` and Phoenix's Rise SDK.

## Use

```ts
import {
  activeMarkets, buildCreateTokenAccountsInstructions, buildDepositInstruction,
  buildOpenInstruction, buildTransactionMessage, fetchExchangeSnapshot,
  fetchOrderBook, marketTermsFromSnapshot, phoenixAccountsFromSnapshot, planBasket,
} from "@equinox/client";

const snapshot = await fetchExchangeSnapshot();
const phoenix = await phoenixAccountsFromSnapshot(snapshot);
const markets = activeMarkets(snapshot);
const ctx = { owner, basketId: 0n, phoenix }; // owner: a kit TransactionSigner

// First deposit: create the token accounts, then deposit 50 USDC.
const deposit = [
  ...(await buildCreateTokenAccountsInstructions(ctx)),
  await buildDepositInstruction(ctx, 50_000_000n),
];

// Open: long TLT, short QQQ, $100 at 2x, 0.5% slippage, sized from live order books.
const leg = async (symbol: string, side: "long" | "short", weight: number) => ({
  market: markets.get(symbol)!,
  terms: marketTermsFromSnapshot(snapshot.markets.find((m) => m.symbol === symbol)!),
  side,
  weight,
  book: await fetchOrderBook(symbol),
});
const plan = planBasket({
  amountUsd: 100,
  leverage: 2,
  slippageBps: 50,
  legs: [await leg("TLT", "long", 50), await leg("QQQ", "short", 50)],
});
if (!plan.orders) throw new Error(plan.legs.find((l) => l.issue)!.issue!); // e.g. "below-minimum"
const open = await buildOpenInstruction(ctx, plan.orders);

const message = buildTransactionMessage({ feePayer: owner, instructions: [open], latestBlockhash });
```

Before its first deposit, each basket's Phoenix trader account must be registered through Phoenix's onboarding API, with the basket address as authority (`getBasketAddresses(ctx).basket`). The backend does this, not the client.

## Layout

- `src/generated/`: Codama output from the program IDL. Don't edit it. After `anchor build`, run `bun run generate`.
- `src/phoenix.ts`: Phoenix accounts and markets, read from the exchange snapshot API. Isolated-only markets (GOLD, SILVER, WTIOIL and others) are left out, because Phoenix rejects them from a cross-margin account, which is what a basket trades from.
- `src/basket.ts`: builders for deposit, open, close, withdraw, claim and close basket, including the extra accounts each needs.
- `src/sizing.ts`: dollar amounts to base lots, and slippage to price limits in ticks.
- `src/plan.ts`: order books, and a basket plan from them: each leg's order, price impact, fees, funding and margin.
- `src/transaction.ts`: v0 transaction messages, compute budget and optional lookup tables.
- `scripts/devnet-check.ts`: devnet checks for the deployed program.
- `scripts/mainnet-init.ts`: mainnet setup: `initialize_config` once, then free simulated checks that a second init and a non-admin pause are rejected.

## Test

```sh
bun run test     # parity with the Rust harness, sizing, transaction size
bun run check    # type-check
```

`test/fixtures/rust-instructions.json` comes from `cargo test --test client_parity` in `equinox-core-program`. Regenerate it whenever the program's accounts or arguments change.
