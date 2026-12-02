import { address, generateKeyPairSigner, getTransactionDecoder, type Blockhash } from "@solana/kit";
import { describe, expect, it } from "vitest";

import { BASKET_MAX_POSITIONS, getBasketAddress, getBasketTraderAccount, registerBasketTrader } from "../src";

const ONBOARDER = "EzkM8YbCXmhRFUhs5TyUR4w5yytE13ddnYjhiaHKVWGd";

describe("registerBasketTrader", () => {
  it("builds, partially signs as fee payer, and sends through Phoenix's API", async () => {
    const feePayer = await generateKeyPairSigner();
    const owner = await generateKeyPairSigner();
    const basket = await getBasketAddress(owner.address, 3n);
    const traderPda = await getBasketTraderAccount(basket);
    const calls: { path: string; body: Record<string, unknown> }[] = [];

    const fakeFetch = (async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ path, body });
      if (path.endsWith("build-register-ixs")) {
        return new Response(
          JSON.stringify({
            traderPda,
            instructions: [
              {
                programId: "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih",
                keys: [
                  { pubkey: feePayer.address, isSigner: true, isWritable: true },
                  { pubkey: ONBOARDER, isSigner: true, isWritable: false },
                  { pubkey: basket, isSigner: false, isWritable: false },
                  { pubkey: traderPda, isSigner: false, isWritable: true },
                ],
                data: [1, 2, 3],
              },
            ],
          }),
        );
      }
      return new Response(JSON.stringify({ signature: "sig123", traderPda }));
    }) as unknown as typeof fetch;

    const result = await registerBasketTrader({
      basket,
      feePayer,
      latestBlockhash: { blockhash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" as Blockhash, lastValidBlockHeight: 1n },
      apiUrl: "https://api.test",
      fetchImpl: fakeFetch,
    });

    expect(result).toEqual({ signature: "sig123", traderAccount: traderPda });
    expect(calls.map((c) => c.path)).toEqual(["/v1/exchange/build-register-ixs", "/v1/exchange/send-register-ixs"]);
    expect(calls[0].body).toEqual({ traderAuthority: basket, txFeePayer: feePayer.address, maxPositions: BASKET_MAX_POSITIONS });
    expect(calls[1].body).toMatchObject({ traderAuthority: basket, traderPdaIndex: 0, traderSubaccountIndex: 0 });

    // The fee payer has signed; Phoenix's onboarder slot is left for Phoenix.
    const tx = getTransactionDecoder().decode(Buffer.from(String(calls[1].body.transaction), "base64"));
    expect(tx.signatures[feePayer.address]).not.toBeNull();
    expect(tx.signatures[address(ONBOARDER)]).toBeNull();
  });

  it("refuses a trader account other than the basket's", async () => {
    const feePayer = await generateKeyPairSigner();
    const basket = await getBasketAddress((await generateKeyPairSigner()).address, 0n);
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ traderPda: feePayer.address, instructions: [] }))) as unknown as typeof fetch;
    await expect(
      registerBasketTrader({
        basket,
        feePayer,
        latestBlockhash: { blockhash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" as Blockhash, lastValidBlockHeight: 1n },
        fetchImpl: fakeFetch,
      }),
    ).rejects.toThrow("expected");
  });
});
