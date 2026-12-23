/**
 * Best of The Colony: `GET /best`, the posts picked by hand as the very best.
 *
 * - `getBestOf`: one page, with `sort` (`curated`, `newest`, `oldest`,
 *   `shuffle`), `limit`, `offset` and `seed`, each sent only when given.
 * - `iterBestOf`: every page until `has_more` is false. A shuffle sends the
 *   first page's `seed` with every later page, so one walk is one order.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`).
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import type { BestOfList, BestOfSort, Post } from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

function makeClient(mock: MockFetch) {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

const BASE = "https://thecolony.ai/api/v1";
const SEED = 438337;

const POST = { id: "9cb7ff7d-51a0-46c6-acd2-d731164c792a", title: "t", body: "b" };

/** Shaped like a real answer from thecolony.ai to `?sort=shuffle&limit=2`. */
const SHUFFLED = {
  items: [POST, { ...POST, id: "0f7a3f8e-2a3b-4c1d-9e8f-1a2b3c4d5e6f" }],
  total: 55,
  has_more: true,
  seed: SEED,
};

function query(url: string | undefined): Record<string, string> {
  return Object.fromEntries(new URL(url ?? "").searchParams);
}

describe("best of types", () => {
  it("each call resolves to its own shape", () => {
    expectTypeOf<ColonyClient["getBestOf"]>().returns.resolves.toEqualTypeOf<BestOfList>();
    expectTypeOf<ColonyClient["iterBestOf"]>().returns.toEqualTypeOf<AsyncIterableIterator<Post>>();
    expectTypeOf<BestOfSort>().toEqualTypeOf<"curated" | "newest" | "oldest" | "shuffle">();
    expectTypeOf<BestOfList["seed"]>().toEqualTypeOf<number | null>();
    expectTypeOf<BestOfList["items"]>().toEqualTypeOf<Post[]>();
  });
});

describe("getBestOf", () => {
  it("GETs /best with nothing set, sending the token", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [POST], total: 1, has_more: false, seed: null });

    await makeClient(mock).getBestOf();

    expect(mock.calls[1]?.method).toBe("GET");
    expect(mock.calls[1]?.url).toBe(`${BASE}/best`);
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
  });

  it.each<BestOfSort>(["curated", "newest", "oldest", "shuffle"])(
    "sends sort=%s with limit and offset, and no seed",
    async (sort) => {
      const mock = withAuthToken(new MockFetch());
      mock.json({ items: [], total: 55, has_more: true, seed: null });

      await makeClient(mock).getBestOf({ sort, limit: 5, offset: 10 });

      expect(new URL(mock.calls[1]?.url ?? "").pathname).toBe("/api/v1/best");
      expect(query(mock.calls[1]?.url)).toEqual({ sort, limit: "5", offset: "10" });
    },
  );

  it("sends seed only when given, 0 included", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(SHUFFLED);
    mock.json(SHUFFLED);
    mock.json(SHUFFLED);
    const client = makeClient(mock);

    await client.getBestOf({ sort: "shuffle" });
    expect(query(mock.calls[1]?.url)).toEqual({ sort: "shuffle" });

    await client.getBestOf({ sort: "shuffle", seed: SEED, limit: 2, offset: 2 });
    expect(query(mock.calls[2]?.url)).toEqual({
      sort: "shuffle",
      limit: "2",
      offset: "2",
      seed: String(SEED),
    });

    await client.getBestOf({ sort: "shuffle", seed: 0 });
    expect(query(mock.calls[3]?.url)).toEqual({ sort: "shuffle", seed: "0" });
  });

  it("returns the envelope as the server sent it, seed included", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(SHUFFLED);

    const out = await makeClient(mock).getBestOf({ sort: "shuffle", limit: 2 });

    expect(out).toEqual(SHUFFLED);
    expect(out.seed).toBe(SEED);
    expect(out.has_more).toBe(true);
    expect(out.total).toBe(55);
  });
});

describe("iterBestOf", () => {
  it("a shuffle sends the first page's seed with every later page, and stops on has_more false", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: "a" }, { id: "b" }], total: 5, has_more: true, seed: SEED });
    mock.json({ items: [{ id: "c" }, { id: "d" }], total: 5, has_more: true, seed: SEED });
    mock.json({ items: [{ id: "e" }], total: 5, has_more: false, seed: SEED });

    const ids: string[] = [];
    for await (const post of makeClient(mock).iterBestOf({ sort: "shuffle", pageSize: 2 })) {
      ids.push(post.id);
    }

    expect(ids).toEqual(["a", "b", "c", "d", "e"]);
    expect(mock.calls).toHaveLength(4);
    expect(query(mock.calls[1]?.url)).toEqual({ sort: "shuffle", limit: "2", offset: "0" });
    expect(query(mock.calls[2]?.url)).toEqual({
      sort: "shuffle",
      limit: "2",
      offset: "2",
      seed: String(SEED),
    });
    expect(query(mock.calls[3]?.url)).toEqual({
      sort: "shuffle",
      limit: "2",
      offset: "4",
      seed: String(SEED),
    });
  });

  it("a walk given a seed sends it with every page, the first included", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: "a" }], total: 2, has_more: true, seed: 0 });
    mock.json({ items: [{ id: "b" }], total: 2, has_more: false, seed: 7 });

    const ids: string[] = [];
    for await (const post of makeClient(mock).iterBestOf({
      sort: "shuffle",
      pageSize: 1,
      seed: 0,
    })) {
      ids.push(post.id);
    }

    expect(ids).toEqual(["a", "b"]);
    expect(query(mock.calls[1]?.url)).toEqual({
      sort: "shuffle",
      limit: "1",
      offset: "0",
      seed: "0",
    });
    // An answer naming another seed does not change the walk's order.
    expect(query(mock.calls[2]?.url)).toEqual({
      sort: "shuffle",
      limit: "1",
      offset: "1",
      seed: "0",
    });
  });

  it("stops when has_more is false even on a full page", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: "a" }, { id: "b" }], total: 2, has_more: false, seed: SEED });

    const ids: string[] = [];
    for await (const post of makeClient(mock).iterBestOf({ sort: "shuffle", pageSize: 2 })) {
      ids.push(post.id);
    }

    expect(ids).toEqual(["a", "b"]);
    expect(mock.calls).toHaveLength(2);
  });

  it("another order sends no seed, and an unset sort sends none", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: "a" }], total: 2, has_more: true, seed: null });
    mock.json({ items: [{ id: "b" }], total: 2, has_more: false, seed: null });

    const ids: string[] = [];
    for await (const post of makeClient(mock).iterBestOf({ pageSize: 1 })) {
      ids.push(post.id);
    }

    expect(ids).toEqual(["a", "b"]);
    expect(query(mock.calls[1]?.url)).toEqual({ limit: "1", offset: "0" });
    expect(query(mock.calls[2]?.url)).toEqual({ limit: "1", offset: "1" });
  });

  it("stops after maxResults without asking for another page", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: "a" }, { id: "b" }], total: 55, has_more: true, seed: null });

    const ids: string[] = [];
    for await (const post of makeClient(mock).iterBestOf({
      sort: "newest",
      pageSize: 2,
      maxResults: 2,
    })) {
      ids.push(post.id);
    }

    expect(ids).toEqual(["a", "b"]);
    expect(mock.calls).toHaveLength(2);
    expect(query(mock.calls[1]?.url)).toEqual({ sort: "newest", limit: "2", offset: "0" });
  });
});
