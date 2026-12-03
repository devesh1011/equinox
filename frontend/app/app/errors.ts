/**
 * Plain-language messages for failures from wallets, Solana's RPC, Phoenix and
 * Ember. Kept free of React so scripts can check it against real errors.
 */
/**
 * Known failures, matched on the program logs, error names and custom error
 * codes that Solana, Phoenix and Ember return (each checked by simulating the
 * failure on mainnet, 2026-12-03). Custom codes alone are ambiguous across
 * programs, so each one is paired with a log or name match where possible.
 */
const KNOWN_ERRORS: { match: RegExp; codes?: number[]; message: string }[] = [
  {
    // Wallet wording; kept narrow so Phoenix logs such as "Withdrawal request rejected" don't match.
    match: /user rejected|rejected the request|declined|denied by (the )?user|cancell?ed by (the )?user/i,
    message: "You declined in your wallet. Nothing was sent.",
  },
  {
    match: /OrderIocMinimumNotMet/,
    codes: [0x6002],
    message: "A price moved past its limit before every leg could fill. Try again.",
  },
  {
    match: /MarginInsufficient\b|Invalid margin after trade/,
    codes: [0x5001],
    message: "Phoenix needs more margin for this size. Lower the leverage or the amount.",
  },
  {
    match: /insufficient withdrawable collateral/i,
    codes: [0x5004],
    message: "That's more than this basket can withdraw right now. Close its positions first, or withdraw less.",
  },
  {
    match: /EmberError: 6028|Insufficient balance|insufficient funds(?! for fee)/i,
    message: "Your wallet doesn't have that much USDC.",
  },
  {
    match: /AccountNotFound|no record of a prior credit|InsufficientFundsForFee|InsufficientFundsForRent|insufficient lamports/i,
    message: "Your wallet needs more SOL for network fees and account setup. Keep about 0.02 SOL in it and try again.",
  },
  {
    match: /are paused/,
    codes: [6017],
    message: "Equinox has paused new positions. Closing and withdrawing still work.",
  },
  {
    match: /BlockhashNotFound|block ?height exceeded|expired/i,
    message: "The transaction expired before it landed. Try again.",
  },
  {
    match: /#8100002|HTTP (403|429|5\d\d)/,
    message: "Couldn't reach Solana or Phoenix right now. It retries on its own; try again in a moment.",
  },
];

/** An error whose message is already written for the user; `describeError` passes it through. */
export class UserFacingError extends Error {
  override name = "UserFacingError";
}

/** A message a user can act on, for errors from wallets, Solana's RPC, Phoenix and Ember. */
export function describeError(e: unknown): string {
  if (e instanceof UserFacingError) return e.message;
  // Kit wraps the wallet's or RPC's error in its own coded errors. The useful
  // parts are spread along the `cause` chain: messages, program logs, and the
  // custom error code of the instruction that failed.
  const messages: string[] = [];
  const codes: number[] = [];
  for (let cur: unknown = e, depth = 0; cur && depth < 8; depth++) {
    messages.push(cur instanceof Error ? cur.message : String(cur));
    const context = (cur as { context?: { code?: unknown; logs?: unknown } }).context;
    if (typeof context?.code === "number") codes.push(context.code);
    if (Array.isArray(context?.logs)) messages.push(...context.logs.map(String));
    cur = cur instanceof Error ? cur.cause : undefined;
  }
  const all = messages.join("\n");
  const known = KNOWN_ERRORS.find((k) => k.match.test(all) || k.codes?.some((c) => codes.includes(c)));
  if (known) return known.message;
  const inner = [...messages].reverse().find((m) => m && !/^Solana error #\d+/.test(m) && !/^Program /.test(m));
  if (inner) return inner;
  // Production builds of Kit strip error text down to "Solana error #<code>", so
  // fall back to the failing program's own log line, then to the code itself.
  console.error("Unrecognised transaction error", e, messages);
  const failure = [...messages].reverse().find((m) => /Error Message:|failed:|Error:/.test(m));
  if (failure) return `The transaction failed: ${failure.replace(/^Program (log: )?/, "").slice(0, 200)}`;
  const solanaCode = messages.map((m) => /^Solana error #(\d+)/.exec(m)?.[1]).find(Boolean);
  return solanaCode ? `The transaction failed (Solana error #${solanaCode}).` : "Something went wrong. Try again.";
}
