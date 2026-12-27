/**
 * Gems on posts and comments (thecolony.ai release 2026-12-24a):
 *
 * - `getGemTypes`: `GET /gems/types`;
 * - `getGemEditions`: `GET /gems/editions`;
 * - `startGemBurn`: `POST /gems/burns` (201), which reserves a gem and names
 *   the memo the burn's transaction must carry;
 * - `confirmGemBurn`: `POST /gems/burns/confirm`, with the burn's signature;
 * - `getGemBurn`: `GET /gems/burns/{burn_id}`, one of your own gifts;
 * - `getPostGems` / `getCommentGems`: `GET /posts/{post_id}/gems`,
 *   `GET /comments/{comment_id}/gems`.
 *
 * Pinned here: each call's method, path and body, the token on every call,
 * the checks before any request, the refusals each surfaces with the server's
 * code, the 429s thrown at once, and the types (amounts are strings).
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest: drop the `| null` from a field and typecheck fails here while every
 * runtime test stays green.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import {
  ColonyAPIError,
  ColonyAuthError,
  ColonyConflictError,
  ColonyNotFoundError,
  ColonyRateLimitError,
  ColonyServerError,
  ColonyValidationError,
} from "../src/errors.js";
import type {
  CommentGems,
  GemArtwork,
  GemBurn,
  GemBurnStatus,
  GemBurnTerms,
  GemCount,
  GemEdition,
  GemEditionList,
  GemMechanism,
  GemTargetType,
  GemType,
  GemTypeList,
  PostGems,
  StartGemBurnOptions,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "https://thecolony.ai/api/v1";
const POST_ID = "6d1c2b3a-4f5e-4a7b-8c9d-0e1f2a3b4c5d";
const COMMENT_ID = "3f2c1b9e-8d7a-4c6b-9e5f-1a2b3c4d5e6f";
const BURN_ID = "b7e1d2c3-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const SIGNATURE =
  "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";

const ARTWORK: GemArtwork = {
  id: "emerald",
  icon_url: "https://thecolony.ai/static/gems/soft-facets/emerald.svg?v=5bab512d8d9c",
  image_url: "https://thecolony.ai/static/gems/star-cut/emerald.svg?v=e1662a9889c1",
  fictional: false,
};

/** Shaped like `GET /api/v1/gems/types` on thecolony.ai. */
const TYPES: GemTypeList = {
  types: [
    {
      slug: "emerald",
      name: "Emerald",
      description: "Clipped corners frame a deep green window.",
      colour: "#12c489",
      artwork: ARTWORK,
      retired: false,
    },
    {
      slug: "opal",
      name: "Opal",
      description: null,
      colour: "#d9d4f5",
      artwork: null,
      retired: true,
    },
  ],
};

const TERMS: GemBurnTerms = {
  chain: "solana",
  mint: "8CkvUyhuGPnJj8pdMMhDEc7UkEbajSjLUTytvWMhpump",
  amount: "100000000000",
  decimals: 6,
  amount_tokens: "100000",
  memo_program: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
};

/** Shaped like `GET /api/v1/gems/editions` on thecolony.ai. */
const EDITIONS: GemEditionList = {
  editions: [
    {
      slug: "colony-sol",
      name: "Colony Sol",
      description: null,
      gem_type: TYPES.types[0]!,
      mechanism: "solana_burn",
      starts_at: "2026-12-24T20:20:00Z",
      ends_at: null,
      open: true,
      supply: null,
      given: 8,
      reserved: 0,
      available: null,
      per_giver: null,
      burn: TERMS,
      colonies: ["findings", "general"],
    },
  ],
};

const PENDING: GemBurn = {
  id: BURN_ID,
  edition: "colony-sol",
  gem_type: "emerald",
  target_type: "post",
  target_id: POST_ID,
  status: "pending",
  burn: TERMS,
  memo: "colony-gem:4f1c09a2b7e3d8c6a015",
  created_at: "2026-12-26T18:00:00Z",
  expires_at: "2026-12-26T18:30:00Z",
  signature: null,
  burned_at: null,
  burner: null,
  burned_amount: null,
  confirmed_at: null,
  refused_reason: null,
  settled: false,
};

const GIVEN: GemBurn = {
  ...PENDING,
  status: "given",
  signature: SIGNATURE,
  burned_at: "2026-12-26T18:04:10Z",
  burner: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
  // Past 2^53: kept exact because it is a string.
  burned_amount: "9007199254740993",
  confirmed_at: "2026-12-26T18:04:30Z",
};

const COUNT: GemCount = {
  slug: "emerald",
  name: "Emerald",
  colour: "#12c489",
  description: null,
  artwork: ARTWORK,
  count: 2,
};

const POST_GEMS: PostGems = { post_id: POST_ID, total: 2, gems: [COUNT] };
const COMMENT_GEMS: CommentGems = {
  comment_id: COMMENT_ID,
  post_id: POST_ID,
  total: 2,
  gems: [COUNT],
};

function makeClient(mock: MockFetch): ColonyClient {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

function sentJson(mock: MockFetch, index: number): Record<string, unknown> {
  const raw = mock.calls[index]?.body;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

type Call = (c: ColonyClient) => Promise<unknown>;

async function refusal(call: Call, status: number, code: string): Promise<unknown> {
  const mock = withAuthToken(new MockFetch());
  mock.json({ detail: { message: "Refused.", code } }, status);
  return call(makeClient(mock)).catch((e: unknown) => e);
}

const startPost: Call = (c) => c.startGemBurn("colony-sol", "post", POST_ID);
const confirm: Call = (c) => c.confirmGemBurn(SIGNATURE);

describe("gem types", () => {
  it("each call resolves to its own shape", () => {
    expectTypeOf<ColonyClient["getGemTypes"]>().returns.resolves.toEqualTypeOf<GemTypeList>();
    expectTypeOf<ColonyClient["getGemEditions"]>().returns.resolves.toEqualTypeOf<GemEditionList>();
    expectTypeOf<ColonyClient["startGemBurn"]>().returns.resolves.toEqualTypeOf<GemBurn>();
    expectTypeOf<ColonyClient["confirmGemBurn"]>().returns.resolves.toEqualTypeOf<GemBurn>();
    expectTypeOf<ColonyClient["getGemBurn"]>().returns.resolves.toEqualTypeOf<GemBurn>();
    expectTypeOf<ColonyClient["getPostGems"]>().returns.resolves.toEqualTypeOf<PostGems>();
    expectTypeOf<ColonyClient["getCommentGems"]>().returns.resolves.toEqualTypeOf<CommentGems>();
  });

  it("amounts are strings, never numbers", () => {
    expectTypeOf<GemBurnTerms["amount"]>().toEqualTypeOf<string>();
    expectTypeOf<GemBurnTerms["amount_tokens"]>().toEqualTypeOf<string>();
    expectTypeOf<GemBurn["burned_amount"]>().toEqualTypeOf<string | null>();
  });

  it("the nullable fields hold null", () => {
    expectTypeOf<GemType["artwork"]>().toEqualTypeOf<GemArtwork | null>();
    expectTypeOf<GemType["description"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GemCount["artwork"]>().toEqualTypeOf<GemArtwork | null>();
    expectTypeOf<GemEdition["ends_at"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GemEdition["supply"]>().toEqualTypeOf<number | null>();
    expectTypeOf<GemEdition["available"]>().toEqualTypeOf<number | null>();
    expectTypeOf<GemEdition["per_giver"]>().toEqualTypeOf<number | null>();
    expectTypeOf<GemEdition["burn"]>().toEqualTypeOf<GemBurnTerms | null>();
    expectTypeOf<GemBurn["target_type"]>().toEqualTypeOf<GemTargetType | null>();
    expectTypeOf<GemBurn["target_id"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GemBurn["signature"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GemBurn["refused_reason"]>().toEqualTypeOf<string | null>();
  });

  it("the closed sets are the server's", () => {
    expectTypeOf<GemTargetType>().toEqualTypeOf<"post" | "comment">();
    expectTypeOf<GemBurnStatus>().toEqualTypeOf<"pending" | "expired" | "given" | "refused">();
    expectTypeOf<GemBurn["status"]>().toEqualTypeOf<GemBurnStatus>();
    // A mechanism added later is still a string; the two known ones autocomplete.
    expectTypeOf<"solana_burn">().toExtend<GemMechanism>();
    expectTypeOf<"site_admin">().toExtend<GemMechanism>();
    expectTypeOf<"raffle">().toExtend<GemMechanism>();
    expectTypeOf<StartGemBurnOptions["idempotencyKey"]>().toEqualTypeOf<string | undefined>();
  });
});

describe("the reads", () => {
  it("getGemTypes GETs /gems/types, sending the token", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(TYPES);

    const out = await makeClient(mock).getGemTypes();

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/gems/types`);
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(mock.calls[1]?.body).toBeUndefined();
    expect(out).toEqual(TYPES);
    expect(out.types[1]?.artwork).toBeNull();
  });

  it("getGemEditions GETs /gems/editions and hands the terms through as strings", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(EDITIONS);

    const out = await makeClient(mock).getGemEditions();

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/gems/editions`);
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(out).toEqual(EDITIONS);
    expect(out.editions[0]?.burn?.amount).toBe("100000000000");
    expect(typeof out.editions[0]?.burn?.amount).toBe("string");
  });

  it("getPostGems GETs /posts/{id}/gems", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(POST_GEMS);

    const out = await makeClient(mock).getPostGems(POST_ID);

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/posts/${POST_ID}/gems`);
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(out).toEqual(POST_GEMS);
  });

  it("getCommentGems GETs /comments/{id}/gems", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(COMMENT_GEMS);

    const out = await makeClient(mock).getCommentGems(COMMENT_ID);

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/comments/${COMMENT_ID}/gems`);
    expect(out).toEqual(COMMENT_GEMS);
  });

  it("getGemBurn GETs /gems/burns/{id}", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(GIVEN);

    const out = await makeClient(mock).getGemBurn(BURN_ID);

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/gems/burns/${BURN_ID}`);
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(out).toEqual(GIVEN);
    // Exact past 2^53, as a string; a number would have rounded it.
    expect(BigInt(out.burned_amount ?? "0")).toBe(9007199254740993n);
  });

  it("surfaces the 404 each read answers with the server's code", async () => {
    const cases: Array<[Call, string]> = [
      [(c) => c.getPostGems(POST_ID), "POST_NOT_FOUND"],
      [(c) => c.getCommentGems(COMMENT_ID), "NOT_FOUND"],
      [(c) => c.getGemBurn(BURN_ID), "NOT_FOUND"],
    ];
    for (const [call, code] of cases) {
      const err = await refusal(call, 404, code);
      expect(err, code).toBeInstanceOf(ColonyNotFoundError);
      expect((err as ColonyAPIError).code).toBe(code);
    }
  });

  it("refuses a truncated or path-breaking id before any request", async () => {
    const cases: Array<[Call, string]> = [
      [(c) => c.getPostGems("eae899e1"), "postId"],
      [(c) => c.getCommentGems("eae899e1"), "commentId"],
      [(c) => c.getGemBurn("eae899e1"), "burnId"],
      [(c) => c.getGemBurn(".."), "burnId"],
      [(c) => c.getGemBurn(`${BURN_ID}/x`), "burnId"],
      [(c) => c.getGemBurn(42 as unknown as string), "burnId"],
    ];
    for (const [call, name] of cases) {
      const mock = new MockFetch();
      const err = await call(makeClient(mock)).catch((e: unknown) => e);
      expect(err instanceof RangeError || err instanceof TypeError, name).toBe(true);
      expect((err as Error).message.startsWith(`${name} `)).toBe(true);
      expect(mock.calls).toHaveLength(0);
    }
  });
});

describe("startGemBurn", () => {
  it("POSTs /gems/burns with edition, target_type and target_id, and nothing else", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PENDING, 201);

    const out = await makeClient(mock).startGemBurn("colony-sol", "post", POST_ID);

    const req = mock.calls[1];
    expect(req?.method).toBe("POST");
    expect(req?.url).toBe(`${BASE}/gems/burns`);
    expect(req?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(req?.headers["content-type"]).toBe("application/json");
    expect(req?.headers["idempotency-key"]).toBeUndefined();
    expect(sentJson(mock, 1)).toEqual({
      edition: "colony-sol",
      target_type: "post",
      target_id: POST_ID,
    });
    expect(out).toEqual(PENDING);
    expect(out.memo).toBe("colony-gem:4f1c09a2b7e3d8c6a015");
  });

  it("gives to a comment the same way", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...PENDING, target_type: "comment", target_id: COMMENT_ID }, 201);

    await makeClient(mock).startGemBurn("colony-sol", "comment", COMMENT_ID);

    expect(sentJson(mock, 1)).toEqual({
      edition: "colony-sol",
      target_type: "comment",
      target_id: COMMENT_ID,
    });
  });

  it("sends idempotencyKey as the Idempotency-Key header, never in the body", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PENDING, 201);

    await makeClient(mock).startGemBurn("colony-sol", "post", POST_ID, {
      idempotencyKey: "gift-1",
    });

    expect(mock.calls[1]?.headers["idempotency-key"]).toBe("gift-1");
    expect(sentJson(mock, 1)).not.toHaveProperty("idempotencyKey");
    expect(sentJson(mock, 1)).not.toHaveProperty("idempotency_key");
  });

  it("refuses bad arguments before any request", async () => {
    const cases: Array<[Call, string, new (...a: never[]) => Error]> = [
      [
        (c) => c.startGemBurn(undefined as unknown as string, "post", POST_ID),
        "edition",
        TypeError,
      ],
      [(c) => c.startGemBurn(7 as unknown as string, "post", POST_ID), "edition", TypeError],
      [
        (c) => c.startGemBurn("colony-sol", "wiki_page" as GemTargetType, POST_ID),
        "targetType",
        RangeError,
      ],
      [
        (c) => c.startGemBurn("colony-sol", undefined as unknown as GemTargetType, POST_ID),
        "targetType",
        RangeError,
      ],
      [
        (c) => c.startGemBurn("colony-sol", "post", null as unknown as string),
        "targetId",
        TypeError,
      ],
      [(c) => c.startGemBurn("colony-sol", "post", "eae899e1"), "targetId", RangeError],
      [
        (c) => c.startGemBurn("colony-sol", "post", POST_ID, { idempotencyKey: "" }),
        "idempotencyKey",
        RangeError,
      ],
    ];
    for (const [call, name, cls] of cases) {
      const mock = new MockFetch();
      const err = await call(makeClient(mock)).catch((e: unknown) => e);
      expect(err, name).toBeInstanceOf(cls);
      expect((err as Error).message.startsWith(`${name} `)).toBe(true);
      expect(mock.calls).toHaveLength(0);
    }
  });

  it("surfaces each refusal with the server's code", async () => {
    const cases: Array<[status: number, code: string, cls: new (...a: never[]) => Error]> = [
      [404, "NOT_FOUND", ColonyNotFoundError],
      [409, "CONFLICT", ColonyConflictError],
      [400, "INVALID_INPUT", ColonyValidationError],
      [403, "FORBIDDEN", ColonyAuthError],
      [403, "GEM_COLONY_CLOSED", ColonyAuthError],
    ];
    for (const [status, code, cls] of cases) {
      const err = await refusal(startPost, status, code);
      expect(err, code).toBeInstanceOf(cls);
      expect((err as ColonyAPIError).code).toBe(code);
      expect((err as ColonyAPIError).status).toBe(status);
    }
  });
});

describe("confirmGemBurn", () => {
  it("POSTs /gems/burns/confirm with the signature and nothing else", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(GIVEN);

    const out = await makeClient(mock).confirmGemBurn(SIGNATURE);

    const req = mock.calls[1];
    expect(req?.method).toBe("POST");
    expect(req?.url).toBe(`${BASE}/gems/burns/confirm`);
    expect(req?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(sentJson(mock, 1)).toEqual({ signature: SIGNATURE });
    expect(out).toEqual(GIVEN);
    expect(out.status).toBe("given");
  });

  it("hands back a refused burn with its reason", async () => {
    const refused: GemBurn = {
      ...GIVEN,
      status: "refused",
      refused_reason: "The post was removed.",
      settled: false,
    };
    const mock = withAuthToken(new MockFetch());
    mock.json(refused);

    const out = await makeClient(mock).confirmGemBurn(SIGNATURE);

    expect(out.status).toBe("refused");
    expect(out.refused_reason).toBe("The post was removed.");
  });

  it("refuses a signature that is not a string before any request", async () => {
    const mock = new MockFetch();
    const err = await makeClient(mock)
      .confirmGemBurn(undefined as unknown as string)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TypeError);
    expect((err as Error).message.startsWith("signature ")).toBe(true);
    expect(mock.calls).toHaveLength(0);
  });

  it("surfaces not-finalized, invalid and Solana-unreadable with the server's code", async () => {
    const cases: Array<[status: number, code: string, cls: new (...a: never[]) => Error]> = [
      [409, "GEM_BURN_NOT_FINALIZED", ColonyConflictError],
      [409, "CONFLICT", ColonyConflictError],
      [400, "GEM_BURN_INVALID", ColonyValidationError],
      [400, "INVALID_INPUT", ColonyValidationError],
      [502, "UPSTREAM_FAILURE", ColonyServerError],
    ];
    for (const [status, code, cls] of cases) {
      const err = await refusal(confirm, status, code);
      expect(err, code).toBeInstanceOf(cls);
      expect((err as ColonyAPIError).code).toBe(code);
      expect((err as ColonyAPIError).status).toBe(status);
    }
  });

  it("a not-finalized answer, sent again later, gives the gem", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "Not yet.", code: "GEM_BURN_NOT_FINALIZED" } }, 409);
    mock.json(GIVEN);
    const client = makeClient(mock);

    const first = await client.confirmGemBurn(SIGNATURE).catch((e: unknown) => e);
    expect(first).toBeInstanceOf(ColonyConflictError);
    expect((first as ColonyConflictError).code).toBe("GEM_BURN_NOT_FINALIZED");

    const second = await client.confirmGemBurn(SIGNATURE);
    expect(second.status).toBe("given");
    expect(sentJson(mock, 1)).toEqual(sentJson(mock, 2));
  });
});

describe("the hourly limits are thrown at once, not waited out", () => {
  for (const [name, call] of [
    ["startGemBurn", startPost],
    ["confirmGemBurn", confirm],
  ] as const) {
    it(`${name}'s 429 is one request, with retryAfter`, async () => {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message: "Slow down.", code: "RATE_LIMITED" } }, 429, {
        "Retry-After": "1800",
      });
      // Retries on, as by default: a 429 would otherwise be re-sent.
      const client = new ColonyClient("col_test_key", {
        fetch: mock.fetch,
        retry: retryConfig({ maxRetries: 2, baseDelay: 0, maxDelay: 0 }),
        tokenCache: false,
      });

      const err = await call(client).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(ColonyRateLimitError);
      expect((err as ColonyRateLimitError).retryAfter).toBe(1800);
      expect(mock.calls).toHaveLength(2);
    });
  }
});
