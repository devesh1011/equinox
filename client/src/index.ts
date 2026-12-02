// Equinox client: build the transactions for one basket on Phoenix.
//
// Typical open flow:
//   const snapshot = await fetchExchangeSnapshot();
//   const phoenix = await phoenixAccountsFromSnapshot(snapshot);
//   const markets = activeMarkets(snapshot);
//   const ctx = { owner, basketId: 0n, phoenix };
//   (or size every leg from live order books with planBasket, then use plan.orders)
//   const legs = [sizeLeg({ market: markets.get("SOL")!, side: "long", notionalUsd: 200, priceUsd, slippageBps: 50 }), ...];
//   const ix = await buildOpenInstruction(ctx, legs);
//   const message = buildTransactionMessage({ feePayer: owner, instructions: [ix], latestBlockhash });

export * from "./basket";
export * from "./phoenix";
export * from "./plan";
export * from "./register";
export * from "./sizing";
export * from "./trader";
export * from "./transaction";
// Generated builders, including the admin instructions (initialize_config,
// set_paused, transfer_admin, accept_admin), account decoders and errors.
export * from "./generated";
