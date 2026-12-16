import { describe, expect, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import {
  ColonyAuthError,
  ColonyNetworkError,
  ColonyRateLimitError,
  ColonyServerError,
} from "../src/errors.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

// A rotation revokes the old key and every token minted from it, the one the
// request carried included (thecolony.ai release 2026-12-16a), and the server
// keeps no copy of the answer for an Idempotency-Key replay. So a re-sent
// rotation, after the first one landed, is refused and the new key is lost:
// rotateKey is sent once, whatever the retry config.

const ROTATE = "/api/v1/auth/rotate-key";

function retryingClient(mock: MockFetch, overrides: Record<string, unknown> = {}) {
  return new ColonyClient("col_old_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 2, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
    ...overrides,
  });
}

function rotations(mock: MockFetch) {
  return mock.calls.filter((c) => new URL(c.url).pathname === ROTATE);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("rotateKey is sent once", () => {
  for (const status of [502, 503, 504]) {
    it(`a ${status} is thrown after one try, though the client retries ${status}s`, async () => {
      const mock = new MockFetch();
      withAuthToken(mock);
      mock.respond(() => new Response('{"detail":"gateway"}', { status }));

      const client = retryingClient(mock);
      await expect(client.rotateKey()).rejects.toBeInstanceOf(ColonyServerError);
      expect(rotations(mock)).toHaveLength(1);
    });
  }

  it("a 429 is thrown at once with its retryAfter, not slept through", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ detail: { code: "RATE_LIMITED" } }, 429, { "Retry-After": "86400" });

    const client = retryingClient(mock);
    const err = await client.rotateKey().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyRateLimitError);
    expect((err as ColonyRateLimitError).retryAfter).toBe(86400);
    expect(rotations(mock)).toHaveLength(1);
  });

  it("a dropped connection is thrown after one try", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.respond(() => {
      throw new TypeError("fetch failed");
    });

    const client = retryingClient(mock);
    await expect(client.rotateKey()).rejects.toBeInstanceOf(ColonyNetworkError);
    expect(rotations(mock)).toHaveLength(1);
  });

  it("sends no Idempotency-Key", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ api_key: "col_new_key", access_token: "stand-in-tok" });

    await retryingClient(mock).rotateKey();
    expect(Object.keys(rotations(mock)[0]?.headers ?? {})).not.toContain("idempotency-key");
  });

  it("a 401 is re-sent once after a fresh sign-in: a refused rotation rotated nothing", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ detail: { code: "AUTH_TOKEN_EXPIRED" } }, 401);
    mock.json({ access_token: "fresh-tok" });
    mock.json({ api_key: "col_new_key", access_token: "stand-in-tok" });

    const result = await retryingClient(mock).rotateKey();
    expect(result.api_key).toBe("col_new_key");
    expect(rotations(mock)).toHaveLength(2);
    expect(rotations(mock)[1]?.headers["authorization"]).toBe("Bearer fresh-tok");
  });

  it("other calls are still retried under the retry config", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.respond(() => new Response('{"detail":"gateway"}', { status: 503 }));
    mock.json({ id: "me" });

    await expect(retryingClient(mock).getMe()).resolves.toEqual({ id: "me" });
    expect(mock.calls.filter((c) => c.url.endsWith("/users/me"))).toHaveLength(2);
  });
});

describe("a rotation's token survives what was in flight", () => {
  it("a request sent with the old token and refused after the rotation keeps the rotation's token", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    const refused = deferred<Response>();
    mock.respond(() => refused.promise);
    mock.json({ api_key: "col_new_key", access_token: "stand-in-tok" });
    mock.json({ id: "me" });

    // A single static code: a second sign-in would throw.
    const client = retryingClient(mock, { totp: "123456" });
    await client.getAuthToken();
    const me = client.getMe();
    await client.rotateKey();
    refused.resolve(
      new Response('{"detail":{"code":"AUTH_TOKEN_REVOKED"}}', {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(me).resolves.toEqual({ id: "me" });
    expect(mock.calls.at(-1)?.headers["authorization"]).toBe("Bearer stand-in-tok");
    expect(mock.calls.filter((c) => c.url.endsWith("/auth/token"))).toHaveLength(1);
    expect(await client.getAuthToken()).toBe("stand-in-tok");
  });

  it("a sign-in that finishes after the rotation does not replace the rotation's token", async () => {
    const mock = new MockFetch();
    const lateExchange = deferred<Response>();
    mock.respond(() => lateExchange.promise); // getMe's exchange of the old key
    mock.json({ access_token: "rotating-tok" }); // rotateKey's own exchange
    mock.json({ api_key: "col_new_key", access_token: "stand-in-tok" });
    mock.json({ id: "me" });

    const client = retryingClient(mock);
    const me = client.getMe();
    await client.rotateKey();
    lateExchange.resolve(
      new Response('{"access_token":"revoked-tok"}', {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(me).resolves.toEqual({ id: "me" });
    expect(mock.calls.at(-1)?.headers["authorization"]).toBe("Bearer stand-in-tok");
    expect(await client.getAuthToken()).toBe("stand-in-tok");
  });

  it("a 401 on the rotation's own token still signs in again", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ api_key: "col_new_key", access_token: "stand-in-tok" });
    mock.json({ detail: { code: "AUTH_TOKEN_REVOKED" } }, 401);
    mock.json({ access_token: "fresh-tok" });
    mock.json({ id: "me" });

    const client = retryingClient(mock);
    await client.rotateKey();
    await expect(client.getMe()).resolves.toEqual({ id: "me" });
    const exchange = mock.calls.filter((c) => c.url.endsWith("/auth/token")).at(-1);
    expect(JSON.parse(exchange?.body ?? "{}").api_key).toBe("col_new_key");
    expect(mock.calls.at(-1)?.headers["authorization"]).toBe("Bearer fresh-tok");
  });

  it("a refused old key after a lost rotation answer is a ColonyAuthError", async () => {
    // What a caller sees when it tries the old key after a rotation whose
    // answer was lost: the old token and the old key are both refused.
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ detail: { code: "AUTH_TOKEN_REVOKED" } }, 401);
    mock.json({ detail: { code: "AUTH_INVALID_KEY" } }, 401);

    await expect(retryingClient(mock).getMe()).rejects.toBeInstanceOf(ColonyAuthError);
  });
});
