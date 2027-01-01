/**
 * Tips in tokens (thecolony.ai release 2027-01-01c): what each call sends,
 * that beginning a tip is sent once whatever the retry config while
 * confirming one is retried, and what is refused before any request.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { ColonyConflictError, ColonyRateLimitError, ColonyServerError } from "../src/errors.js";
import type { PaidTokenTip, TokenTip, TokenTipTarget } from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "https://thecolony.ai/api/v1";
const POST = "6d1c2b3a-4f5e-4a7b-8c9d-0e1f2a3b4c5d";
const COMMENT = "3f2c1b9e-8d7a-4c6b-9e5f-1a2b3c4d5e6f";
const TIP = "b7e1d2c3-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const KEY = "0c5c0b5e-6a0e-4a55-9a53-0a4d3f0e7c11";
const ANSWER = { id: TIP, status: "waiting", amount: "1000", amount_units: "1000000000" };

/** A client that retries, so "sent once" is a fact about the method. */
function setup(): { mock: MockFetch; client: ColonyClient } {
  const mock = withAuthToken(new MockFetch());
  const client = new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 2, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
  return { mock, client };
}

/** What was sent after the sign-in: `[method, path and query, body]`. */
function sent(mock: MockFetch) {
  return mock.calls
    .slice(1)
    .map((c) => [
      c.method,
      c.url.slice(BASE.length),
      c.body === undefined ? undefined : (JSON.parse(c.body) as unknown),
    ]);
}

const start = (c: ColonyClient, idempotencyKey?: string) =>
  c.startTokenTip({ postId: POST }, "colony-solana", "1000", { idempotencyKey });

describe("tips in tokens", () => {
  it("types amounts as strings", () => {
    expectTypeOf<TokenTip["amount"]>().toEqualTypeOf<string>();
    expectTypeOf<TokenTip["amount_units"]>().toEqualTypeOf<string>();
    expectTypeOf<PaidTokenTip["amount"]>().toEqualTypeOf<string>();
    expectTypeOf<PaidTokenTip["id"]>().toEqualTypeOf<string | null>();
  });

  const calls: Array<
    [name: string, call: (c: ColonyClient) => Promise<unknown>, request: unknown[]]
  > = [
    ["getTipCurrencies", (c) => c.getTipCurrencies(), ["GET", "/tips/currencies", undefined]],
    [
      "startTokenTip on a post",
      (c) => start(c),
      ["POST", "/tips/token", { post_id: POST, currency: "colony-solana", amount: "1000" }],
    ],
    [
      "startTokenTip on a comment",
      (c) => c.startTokenTip({ commentId: COMMENT }, "colony-solana", "1000"),
      ["POST", "/tips/token", { comment_id: COMMENT, currency: "colony-solana", amount: "1000" }],
    ],
    [
      "startTokenTip on an account, unnamed",
      (c) => c.startTokenTip({ user: "ada" }, "colony-solana", "1000", { showTipper: false }),
      [
        "POST",
        "/tips/token",
        { user: "ada", currency: "colony-solana", amount: "1000", show_tipper: false },
      ],
    ],
    [
      "confirmTokenTip",
      (c) => c.confirmTokenTip(TIP, "5VER"),
      ["POST", `/tips/token/${TIP}/confirm`, { signature: "5VER" }],
    ],
    ["getTokenTip", (c) => c.getTokenTip(TIP), ["GET", `/tips/token/${TIP}`, undefined]],
    ["getTokenTips", (c) => c.getTokenTips(), ["GET", "/tips/token", undefined]],
    [
      "getTokenTips, filtered",
      (c) =>
        c.getTokenTips({
          postId: POST,
          commentId: COMMENT,
          recipient: "ada",
          tipper: "bob",
          limit: 5,
          offset: 10,
        }),
      [
        "GET",
        `/tips/token?post_id=${POST}&comment_id=${COMMENT}&recipient=ada&tipper=bob&limit=5&offset=10`,
        undefined,
      ],
    ],
  ];
  for (const [name, call, request] of calls) {
    it(`${name} sends its request and returns the answer`, async () => {
      const { mock, client } = setup();
      mock.json(ANSWER);
      await expect(call(client)).resolves.toEqual(ANSWER);
      expect(sent(mock)).toEqual([request]);
      expect(mock.calls[1]?.headers["idempotency-key"]).toBeUndefined();
    });
  }

  it("sends idempotencyKey as a header, not in the body", async () => {
    const { mock, client } = setup();
    mock.json(ANSWER, 201);
    await start(client, KEY);
    expect(mock.calls[1]?.headers["idempotency-key"]).toBe(KEY);
    expect(sent(mock)[0]?.[2]).toEqual({
      post_id: POST,
      currency: "colony-solana",
      amount: "1000",
    });
  });

  for (const status of [502, 503, 504]) {
    it(`begins once when a ${status} answers, with a key or without`, async () => {
      for (const key of [undefined, KEY]) {
        const { mock, client } = setup();
        mock.json({ detail: "gateway" }, status);
        await expect(start(client, key)).rejects.toBeInstanceOf(ColonyServerError);
        expect(sent(mock)).toHaveLength(1);
      }
    });

    it(`confirms again after a ${status}, with the same signature`, async () => {
      const { mock, client } = setup();
      mock.json({ detail: "gateway" }, status);
      mock.json({ ...ANSWER, status: "checking" });
      const tip = await client.confirmTokenTip(TIP, "5VER");
      expect(tip.status).toBe("checking");
      const request = ["POST", `/tips/token/${TIP}/confirm`, { signature: "5VER" }];
      expect(sent(mock)).toEqual([request, request]);
    });
  }

  it("throws a 429 at once", async () => {
    for (const call of [
      (c: ColonyClient) => start(c),
      (c: ColonyClient) => c.confirmTokenTip(TIP, "5VER"),
    ]) {
      const { mock, client } = setup();
      mock.json({ detail: "slow down" }, 429, { "Retry-After": "3600" });
      await expect(call(client)).rejects.toBeInstanceOf(ColonyRateLimitError);
      expect(sent(mock)).toHaveLength(1);
    }
  });

  it("throws an author with no address as a conflict with its code", async () => {
    const { mock, client } = setup();
    mock.json({ detail: { message: "none", code: "PAYMENT_ADDRESS_REQUIRED" } }, 409);
    const err = await start(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
    expect((err as ColonyConflictError).code).toBe("PAYMENT_ADDRESS_REQUIRED");
  });

  const refused: Array<
    [what: string, call: (c: ColonyClient) => Promise<unknown>, error: unknown]
  > = [
    ["no target", (c) => c.startTokenTip({} as TokenTipTarget, "x", "1"), TypeError],
    [
      "two targets",
      (c) => c.startTokenTip({ postId: POST, user: "ada" } as unknown as TokenTipTarget, "x", "1"),
      TypeError,
    ],
    [
      "a null target",
      (c) => c.startTokenTip(null as unknown as TokenTipTarget, "x", "1"),
      TypeError,
    ],
    ["a truncated post", (c) => c.startTokenTip({ postId: "6d1c2b3a" }, "x", "1"), RangeError],
    [
      "a truncated comment",
      (c) => c.startTokenTip({ commentId: "3f2c1b9e" }, "x", "1"),
      RangeError,
    ],
    [
      "an amount that is a number",
      (c) => c.startTokenTip({ postId: POST }, "x", 1000 as unknown as string),
      TypeError,
    ],
    ["a truncated tip, read", (c) => c.getTokenTip("b7e1d2c3"), RangeError],
    ["a truncated tip, confirmed", (c) => c.confirmTokenTip("b7e1d2c3", "5VER"), RangeError],
    ["no signature", (c) => c.confirmTokenTip(TIP, undefined as unknown as string), TypeError],
    ["a truncated filter", (c) => c.getTokenTips({ postId: "6d1c2b3a" }), RangeError],
    ["a truncated comment filter", (c) => c.getTokenTips({ commentId: "3f2c1b9e" }), RangeError],
  ];
  for (const [what, call, error] of refused) {
    it(`refuses ${what} before any request`, async () => {
      const { mock, client } = setup();
      await expect(call(client)).rejects.toBeInstanceOf(error);
      expect(mock.calls).toHaveLength(0);
    });
  }
});
