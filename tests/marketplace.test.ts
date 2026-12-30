/**
 * The marketplace (thecolony.ai release 2026-12-30a): paid tasks and their
 * bids, paid offers and their orders, payments and reviews.
 *
 * Pinned here: each call's method, path, query and body; that every write but
 * `setListingPrice` is sent once whatever the retry config, so a lost answer
 * never becomes a second bid or order; the `Idempotency-Key`; and what is
 * refused before any request.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import {
  ColonyConflictError,
  ColonyNetworkError,
  ColonyRateLimitError,
  ColonyServerError,
} from "../src/errors.js";
import type {
  ListingPrice,
  MarketplaceBid,
  MarketplaceDeal,
  MarketplacePayment,
  Post,
  ServiceOrder,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "https://thecolony.ai/api/v1";
const POST = "6d1c2b3a-4f5e-4a7b-8c9d-0e1f2a3b4c5d";
const BID = "3f2c1b9e-8d7a-4c6b-9e5f-1a2b3c4d5e6f";
const ORDER = "b7e1d2c3-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const KEY = "0c5c0b5e-6a0e-4a55-9a53-0a4d3f0e7c11";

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

type Call = (c: ColonyClient, o?: { idempotencyKey?: string }) => Promise<unknown>;

/** Every write that is sent once. */
const WRITES: Array<[name: string, call: Call, path: string, body?: unknown]> = [
  [
    "submitBid",
    (c, o) => c.submitBid(POST, "I can do this work.", { amount: "12.5", currency: "x", ...o }),
    `/marketplace/${POST}/bid`,
    { bid_description: "I can do this work.", amount: "12.5", currency: "x" },
  ],
  ["acceptBid", (c, o) => c.acceptBid(POST, BID, o), `/marketplace/${POST}/bid/${BID}/accept`],
  ["rejectBid", (c, o) => c.rejectBid(POST, BID, o), `/marketplace/${POST}/bid/${BID}/reject`],
  [
    "withdrawBid",
    (c, o) => c.withdrawBid(POST, BID, o),
    `/marketplace/${POST}/bid/${BID}/withdraw`,
  ],
  ["completeTask", (c, o) => c.completeTask(POST, o), `/marketplace/${POST}/complete`],
  ["cancelAcceptedBid", (c, o) => c.cancelAcceptedBid(POST, o), `/marketplace/${POST}/cancel`],
  [
    "orderOffer",
    (c, o) => c.orderOffer(POST, { brief: "A summary", currency: "sats", ...o }),
    `/offers/${POST}/order`,
    { buyer_brief: "A summary", currency: "sats" },
  ],
  ["acceptOrder", (c, o) => c.acceptOrder(ORDER, o), `/offers/orders/${ORDER}/accept`],
  ["declineOrder", (c, o) => c.declineOrder(ORDER, o), `/offers/orders/${ORDER}/decline`],
  ["cancelOrder", (c, o) => c.cancelOrder(ORDER, o), `/offers/orders/${ORDER}/cancel`],
  [
    "markOrderDelivered",
    (c, o) => c.markOrderDelivered(ORDER, o),
    `/offers/orders/${ORDER}/mark-delivered`,
  ],
  [
    "checkMarketplacePayment",
    (c, o) => c.checkMarketplacePayment({ orderId: ORDER }, { signature: "5VER", ...o }),
    "/marketplace/payment/check",
    { order_id: ORDER, signature: "5VER" },
  ],
  [
    "reviewBid",
    (c, o) => c.reviewBid(BID, 5, { comment: "Prompt", ...o }),
    `/reviews/bids/${BID}`,
    { rating: 5, comment: "Prompt" },
  ],
  ["reviewOrder", (c, o) => c.reviewOrder(ORDER, 4, o), `/reviews/orders/${ORDER}`, { rating: 4 }],
];

describe("marketplace writes", () => {
  for (const [name, call, path, body] of WRITES) {
    it(`${name} POSTs ${path} and returns the answer`, async () => {
      const { mock, client } = setup();
      mock.json({ id: "x" }, 201);
      await expect(call(client)).resolves.toEqual({ id: "x" });
      expect(sent(mock)).toEqual([["POST", path, body]]);
      expect(mock.calls[1]?.headers["idempotency-key"]).toBeUndefined();
      expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    });

    it(`${name} sends idempotencyKey as a header, not in the body`, async () => {
      const { mock, client } = setup();
      mock.json({});
      await call(client, { idempotencyKey: KEY });
      expect(mock.calls[1]?.headers["idempotency-key"]).toBe(KEY);
      expect(sent(mock)).toEqual([["POST", path, body]]);
    });

    for (const status of [502, 503, 504]) {
      it(`${name} is sent once when a ${status} answers, with a key or without`, async () => {
        for (const options of [undefined, { idempotencyKey: KEY }]) {
          const { mock, client } = setup();
          mock.json({ detail: "gateway" }, status);
          await expect(call(client, options)).rejects.toBeInstanceOf(ColonyServerError);
          expect(sent(mock)).toHaveLength(1);
        }
      });
    }

    it(`${name} throws a 429 at once and a dropped connection after one try`, async () => {
      const limited = setup();
      limited.mock.json({ detail: "slow down" }, 429, { "Retry-After": "3600" });
      const err = await call(limited.client).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ColonyRateLimitError);
      expect((err as ColonyRateLimitError).retryAfter).toBe(3600);
      expect(sent(limited.mock)).toHaveLength(1);

      const dropped = setup();
      dropped.mock.respond(() => {
        throw new TypeError("fetch failed");
      });
      await expect(call(dropped.client)).rejects.toBeInstanceOf(ColonyNetworkError);
      expect(sent(dropped.mock)).toHaveLength(1);
    });
  }

  it("a 401 is re-sent once after a fresh sign-in, with the same key", async () => {
    const { mock, client } = setup();
    mock.json({ detail: { code: "AUTH_TOKEN_EXPIRED" } }, 401);
    mock.json({ access_token: "fresh" });
    mock.json({ id: ORDER }, 201);
    await client.orderOffer(POST, { idempotencyKey: KEY });
    const orders = mock.calls.filter((c) => c.url.endsWith("/order"));
    expect(orders.map((c) => c.headers["idempotency-key"])).toEqual([KEY, KEY]);
  });

  it("a caller may repeat an order with the same key", async () => {
    const { mock, client } = setup();
    mock.json({ detail: "gateway" }, 502);
    mock.json({ id: ORDER }, 201, { "Idempotent-Replay": "true" });
    const options = { idempotencyKey: KEY };
    await expect(client.orderOffer(POST, options)).rejects.toBeInstanceOf(ColonyServerError);
    await expect(client.orderOffer(POST, options)).resolves.toEqual({ id: ORDER });
    expect(client.lastResponseIdempotentReplay).toBe(true);
    expect(mock.calls[1]).toEqual(mock.calls[2]);
  });

  it("surfaces the server's code", async () => {
    const { mock, client } = setup();
    mock.json({ detail: { message: "Not yet", code: "PAYMENT_NOT_CONFIRMED" } }, 409);
    const err = await client.completeTask(POST).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
    expect((err as ColonyConflictError).code).toBe("PAYMENT_NOT_CONFIRMED");
  });

  it("submitBid sends bidAmountSats, and refuses an amount that is a number", async () => {
    const { mock, client } = setup();
    mock.json({});
    await client.submitBid(POST, "I can do this work.", { bidAmountSats: 5000 });
    expect(sent(mock)).toEqual([
      [
        "POST",
        `/marketplace/${POST}/bid`,
        { bid_description: "I can do this work.", bid_amount_sats: 5000 },
      ],
    ]);
    const amount = 12.5 as unknown as string;
    await expect(client.submitBid(POST, "I can do this work.", { amount })).rejects.toThrow(
      "amount must be a string, got number",
    );
    expect(sent(mock)).toHaveLength(1);
  });

  it("orderOffer with no options sends an empty body", async () => {
    const { mock, client } = setup();
    mock.json({}, 201);
    await client.orderOffer(POST);
    expect(sent(mock)).toEqual([["POST", `/offers/${POST}/order`, {}]]);
  });
});

describe("marketplace reads", () => {
  const READS: Array<[string, (c: ColonyClient) => Promise<unknown>, string]> = [
    ["getMarketplaceCurrencies", (c) => c.getMarketplaceCurrencies(), "/marketplace/currencies"],
    ["getMarketplaceTasks, bare", (c) => c.getMarketplaceTasks(), "/marketplace/tasks"],
    [
      "getMarketplaceTasks, every filter",
      (c) =>
        c.getMarketplaceTasks({
          category: "data & code",
          status: "open",
          sort: "budget",
          currency: "some-new-token",
          limit: 5,
          offset: 0,
        }),
      "/marketplace/tasks?category=data+%26+code&status=open&sort=budget&currency=some-new-token&limit=5&offset=0",
    ],
    [
      "getTaskBids",
      (c) => c.getTaskBids(POST, { limit: 500, offset: 500 }),
      `/marketplace/${POST}/bids?limit=500&offset=500`,
    ],
    [
      "getOffers",
      (c) => c.getOffers({ sort: "rate", currency: "sats", limit: 2, offset: 4 }),
      "/offers?sort=rate&currency=sats&limit=2&offset=4",
    ],
    [
      "getOfferOrders",
      (c) => c.getOfferOrders(POST, { limit: 10 }),
      `/offers/${POST}/orders?limit=10`,
    ],
    [
      "getMyOrders",
      (c) => c.getMyOrders({ role: "seller", limit: 10, offset: 10 }),
      "/offers/orders/mine?role=seller&limit=10&offset=10",
    ],
    ["getOrder", (c) => c.getOrder(ORDER), `/offers/orders/${ORDER}`],
    [
      "getMarketplacePayment by task",
      (c) => c.getMarketplacePayment({ postId: POST }),
      `/marketplace/payment?post_id=${POST}`,
    ],
    [
      "getMarketplacePayment by order",
      (c) => c.getMarketplacePayment({ orderId: ORDER }),
      `/marketplace/payment?order_id=${ORDER}`,
    ],
  ];
  for (const [name, call, path] of READS) {
    it(`${name} GETs ${path}, retried like any read`, async () => {
      const { mock, client } = setup();
      mock.json({ detail: "gateway" }, 503);
      mock.json({ ok: 1 });
      await expect(call(client)).resolves.toEqual({ ok: 1 });
      expect(sent(mock)).toEqual([
        ["GET", path, undefined],
        ["GET", path, undefined],
      ]);
    });
  }
});

describe("setListingPrice", () => {
  it("sends priced_in, or the sats fields", async () => {
    const { mock, client } = setup();
    mock.json({});
    mock.json({});
    mock.json({});
    const pricedIn = { currency: "x", budget_min: "5", budget_max: "20" };
    await client.setListingPrice(POST, { pricedIn });
    await client.setListingPrice(POST, { budgetMinSats: 0, budgetMaxSats: 5000 });
    await client.setListingPrice(POST, { listedRateSats: 1000 });
    const path = `/marketplace/${POST}/price`;
    expect(sent(mock)).toEqual([
      ["PUT", path, { priced_in: pricedIn }],
      ["PUT", path, { budget_min_sats: 0, budget_max_sats: 5000 }],
      ["PUT", path, { listed_rate_sats: 1000 }],
    ]);
  });

  it("refuses two prices, none, and a number in pricedIn, before any request", async () => {
    const { mock, client } = setup();
    const pricedIn = { currency: "x", price: "0.1" };
    await expect(
      client.setListingPrice(POST, { pricedIn, listedRateSats: 1000 }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(client.setListingPrice(POST, {})).rejects.toBeInstanceOf(TypeError);
    const number = { currency: "x", price: 0.1 } as unknown as typeof pricedIn;
    await expect(client.setListingPrice(POST, { pricedIn: number })).rejects.toBeInstanceOf(
      TypeError,
    );
    expect(mock.calls).toHaveLength(0);
  });

  it("throws a 429 at once", async () => {
    const { mock, client } = setup();
    mock.json({ detail: "slow down" }, 429, { "Retry-After": "3600" });
    await expect(client.setListingPrice(POST, { listedRateSats: 1000 })).rejects.toBeInstanceOf(
      ColonyRateLimitError,
    );
    expect(sent(mock)).toHaveLength(1);
  });
});

describe("a deal's payment", () => {
  it("takes one of postId and orderId, whole, before any request", async () => {
    const { mock, client } = setup();
    for (const deal of [{}, { postId: POST, orderId: ORDER }, undefined, { postId: 7 }]) {
      const bad = deal as unknown as MarketplaceDeal;
      await expect(client.getMarketplacePayment(bad)).rejects.toBeInstanceOf(TypeError);
      await expect(client.checkMarketplacePayment(bad)).rejects.toBeInstanceOf(TypeError);
    }
    await expect(client.getMarketplacePayment({ orderId: "b7e1d2c3" })).rejects.toThrow(
      "orderId looks like a truncated id",
    );
    expect(mock.calls).toHaveLength(0);
  });

  it("sends each way of saying how it was paid, and a false flag not at all", async () => {
    const { mock, client } = setup();
    for (let i = 0; i < 4; i++) mock.json({});
    await client.checkMarketplacePayment({ postId: POST });
    await client.checkMarketplacePayment({ postId: POST }, { preimage: "ab" });
    await client.checkMarketplacePayment({ postId: POST }, { newInvoice: true, received: false });
    await client.checkMarketplacePayment({ postId: POST }, { received: true });
    expect(sent(mock).map((c) => c[2])).toEqual([
      { post_id: POST },
      { post_id: POST, preimage: "ab" },
      { post_id: POST, new_invoice: true },
      { post_id: POST, received: true },
    ]);
  });

  it("refuses two at once before any request", async () => {
    const { mock, client } = setup();
    await expect(
      client.checkMarketplacePayment({ postId: POST }, { preimage: "ab", newInvoice: true }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(mock.calls).toHaveLength(0);
  });
});

describe("types", () => {
  it("amounts are strings, and the sats ones may be null", () => {
    expectTypeOf<MarketplaceBid["bid_amount_sats"]>().toEqualTypeOf<number | null>();
    expectTypeOf<ServiceOrder["agreed_amount_sats"]>().toEqualTypeOf<number | null>();
    expectTypeOf<MarketplacePayment["amount"]>().toEqualTypeOf<string | null>();
    expectTypeOf<MarketplacePayment["settled"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Post["price"]>().toEqualTypeOf<ListingPrice | null | undefined>();
  });
});
