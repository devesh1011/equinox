# Equinox

**Trade a market view, not a pile of positions.** Equinox opens a basket of Phoenix perps (long and short, across crypto, US stocks, ETFs and FX) in one Solana transaction. Either every leg fills or none does. Each basket gets its own margin account, so one basket going wrong can't liquidate another.

- **Live app:** https://equinox-deveshk237-9621s-projects.vercel.app/app
- **Program (mainnet):** [`5LYw7CDXGF8kcveNL3hCvpdLjZmAUaoRQB6VTrCJRJQ5`](https://solscan.io/account/5LYw7CDXGF8kcveNL3hCvpdLjZmAUaoRQB6VTrCJRJQ5)
- Built for the Solana Perps & Prediction Markets hackathon.

## The problem

Plenty of traders already have a view like "AI stocks beat the index" or "SOL gains on ETH". Expressing it on Solana today means opening, sizing and watching 4–6 separate perps, one transaction at a time. If the third leg fails, the first two are already open. Nothing shows the basket as one position with one P&L, and nothing closes it in one click.

## What Equinox does

1. **Build a basket.** Start from a theme or pick markets, long or short, and drag the weights. Choose the amount and leverage (1× to 25×, limited by what the basket's markets allow together).
2. **Preview it against the live order books:** each leg's size and fill price, price impact, fees, funding per day, and how far prices can move before liquidation.
3. **Open it with one wallet approval.** Deposit and every leg go in a single transaction. Each leg carries a worst-price limit. If any leg can't fill within it, the whole transaction reverts and the USDC never leaves the wallet.
4. **Track it as one position:** total and per-leg P&L, funding, margin health and liquidation distance, read live from Phoenix.
5. **Close it in one click, then withdraw** USDC back to the wallet.

Onboarding is three steps: connect a wallet (Phantom, Solflare, Backpack or any Wallet Standard wallet), add USDC (by transfer, or swap SOL to USDC through Jupiter in the app), and open the first basket.

## How it works

### One Phoenix account per basket

Each basket is a program address (PDA) with seeds `["basket", owner, basket_id]`. That PDA is the authority of its own Phoenix trader account, with its own collateral and liquidation boundary. It has to be this way: Phoenix's isolated subaccounts hold one position each, and a wallet can activate only one cross-margin account. Baskets kept inside the user's own account would net together in any market they share.

There's no basket state account. The owner is part of the seeds, so every instruction requires the owner's signature and re-derives the PDA. Positions are read from Phoenix; names and themes live in the browser.

### The program

An Anchor program in [`equinox-core-program`](equinox-core-program). It calls Phoenix, Ember (Phoenix's USDC wrapper) and Hawkeye (Phoenix's margin reader) by CPI.

| Instruction                                                         | Does                                                                                                                                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deposit`                                                           | Wraps the owner's USDC through Ember into the basket's collateral account, then makes a PDA-signed Phoenix deposit.                                                   |
| `open`                                                              | One PDA-signed market order per leg (up to 6), each with a full-fill minimum and a worst-price limit. Any failure reverts every leg.                                  |
| `close`                                                             | One reduce-only order per position, sized from the trader account, never from the client. A Hawkeye margin read then fails the transaction if anything is still open. |
| `withdraw` / `claim`                                                | PDA-signed Phoenix withdraw, Ember unwrap, USDC to the owner. A withdrawal Phoenix queues is collected later with `claim`.                                            |
| `close_basket`                                                      | Closes the basket's empty token accounts and returns their rent.                                                                                                      |
| `initialize_config`, `set_paused`, `transfer_admin`, `accept_admin` | Admin. Pausing blocks only `deposit` and `open`. Closing and withdrawing always work, and the admin has no access to basket funds.                                    |

Every basket instruction checks the PDA seeds and the Phoenix, Ember, Hawkeye and Token program ids.

### Sizing and leverage

The client sizes each leg from the live order book (amount × leverage × weight ÷ price, rounded to the market's lot size) and sets each leg's price limit. Leverage applies to the whole basket. Phoenix margins the basket's account as a whole: the sum of each position's value over its market's max leverage must stay within the collateral. So a basket's maximum leverage is `1 / Σ weight × (1/max leverage + taker fee)`, and a high-leverage leg makes room for a low-leverage one.

### One transaction, one approval

Deposit plus open fits in one transaction through Equinox's address lookup table, [`H3NbDmRX…`](https://solscan.io/account/H3NbDmRXnAU6AWDuv8m1onrgRbdobuiE6P1H8eUxmTS6). It holds Phoenix's shared accounts and the order book and spline of all 102 basket markets. Simulated on mainnet on 2026-12-03:

| Basket | Deposit + open, without the table  | With the table | Compute units |
| ------ | ---------------------------------- | -------------- | ------------- |
| 2 legs | 1,203 bytes                        | 679 bytes      | 362k          |
| 4 legs | 1,369 bytes (over the 1,232 limit) | 721 bytes      | 737k          |
| 6 legs | 1,535 bytes (over the limit)       | 763 bytes      | 844k          |

A brand-new basket also needs one registration approval first, because Phoenix co-signs the account creation.

### No backend

The browser talks to Solana, Phoenix's public API and Jupiter directly. Users sign everything in their own wallet and pay their own fees, including the basket account's rent (about 0.0084 SOL, which Phoenix keeps). Equinox holds no keys and no funds.

## Mainnet proof

A full round trip on 2026-12-02, run by [`client/scripts/mainnet-round-trip.ts`](client/scripts/mainnet-round-trip.ts): $5 at 1.2×, long SOL and short ETH.

| Step                                  | Transaction                                                                                                                 | Compute units | Bytes |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------- | ----- |
| Register the basket's Phoenix account | [3r9sYqQg…](https://solscan.io/tx/3r9sYqQgktKDMZT8ErLdHnWsQBLWjNngAvKFyzfdzFiaPFeF39K6rVASxLU5UjBUKLZcecuevpgd1GanhauwsdmM) | 26,059        | 583   |
| Deposit $5                            | [3faxN6Q6…](https://solscan.io/tx/3faxN6Q6q2SXUBG7pibTLG72Fb9k9vfyWZGdPzCUBzaJizGJXXUsFwmKMEMaxwhcUZaaBiXSsSqPLSP5PqCuciS1) | 101,831       | 970   |
| Open both legs in one instruction     | [4RQFj1u8…](https://solscan.io/tx/4RQFj1u87VM55wBVYCTT19Pbg77bkJMxYUygnHgTxY82bXHWjvBvAXDzmZoZjx4HLTtaa5tQ7pma2vw76rrvM7Fy) | 322,104       | 709   |
| Close both legs                       | [3ZfNZXC6…](https://solscan.io/tx/3ZfNZXC691Napgq8pHBvLMDhDdrhuWTnBWPstuNpfK4WzD1SMyR9c2vaJ4wbGjE83XpaKcfRjfVMphM2uJY4VUYA) | 430,795       | 691   |
| Withdraw $4.996291 as USDC            | [2LC9FaTt…](https://solscan.io/tx/2LC9FaTtatBkhYpsP6WNcnNyBJpyXmY3w4fNYbEEV4ZSAh4fJ7CYYkydYsL44uoPxT1imty1Wod26emusBtUrLxt) | 80,866        | 877   |
| Close the basket's token accounts     | [UWEtfcfe…](https://solscan.io/tx/UWEtfcfeFJvdXqht6S74NrpKPgqVQGupwVvrzt1F7dd5kNguwuGZSyc4ZicSULeKgKRgApbXp4MyvzwkCasNBBS)  | 16,886        | 438   |

The trip cost 0.003709 USDC in fees and spread. The program was deployed on 2026-12-02 ([deploy tx](https://solscan.io/tx/2uNX6Eg7isPSfsUSctjkVqKEeNKQPAmovcfECBmbDK7aEXyediPfr3JLRA5BCDaNTipa2gdvmZUqB1486f3SHypj)), and its on-chain bytes match the tested build.

## Repository

| Folder                                         | What's in it                                                                                                                                                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`equinox-core-program`](equinox-core-program) | The Anchor program and its LiteSVM tests.                                                                                                                                                                  |
| [`client`](client)                             | TypeScript library on `@solana/kit`: instruction builders generated from the IDL by Codama, basket planning and sizing, Phoenix account and market loading, transaction assembly, and the mainnet scripts. |
| [`frontend`](frontend)                         | Next.js app: landing page, builder, portfolio, basket pages, Funds window and onboarding.                                                                                                                  |

## Run it

The app runs against mainnet, because Phoenix only exists there.

```sh
cd client && bun install
cd ../frontend && bun install
# Optional: a dedicated RPC. Without it the app uses a public one.
echo 'NEXT_PUBLIC_SOLANA_RPC_URL=https://mainnet.helius-rpc.com/?api-key=…' > .env.local
bun dev   # http://localhost:3000/app
```

## Tests

```sh
# Program: 25 LiteSVM tests against Phoenix, Ember and Hawkeye's mainnet binaries
cd equinox-core-program && anchor build && cargo test

# Client: sizing, planning, leverage limits, and byte-for-byte parity with the program tests
cd client && bun run test
```

The program tests cover the full lifecycle (deposit, multi-leg open, close, withdraw, claim), rollback of the whole basket when one leg can't fill or would only partly fill, baskets staying isolated from each other, owner and PDA checks, and the admin controls.

## Known limits

- **Single-key upgrade authority.** The program's upgrade authority and admin are one key, not a multisig. `transfer_admin` exists to move the admin role to a multisig.
- **Gold, silver, oil and some other Phoenix markets** are isolated-only on Phoenix, so a basket can't include them.
- **Basket names and themes live in the browser.** On another device a basket shows its legs instead.
- **Leg weights are set at open.** There's no rebalancing, partial close, limit order or stop-loss on a basket yet.
- **Perps are leveraged and can lose more than you expect.** Equinox doesn't give investment advice.
