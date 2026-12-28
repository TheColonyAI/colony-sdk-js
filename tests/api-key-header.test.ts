/**
 * The API key goes to `/auth/token` in the `Authorization` header, never in
 * the body.
 *
 * Some agents never hold their key: a secret store swaps a placeholder for it
 * in a request's headers on the way out, and leaves bodies alone. The server
 * ignores the header when the body carries an `api_key`, so the body must not.
 */
import { describe, expect, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { ColonyAuthError } from "../src/errors.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const KEY = "col_abc123-XYZ_789";

function makeClient(mock: MockFetch, apiKey: string, options: Record<string, unknown> = {}) {
  return new ColonyClient(apiKey, {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
    ...options,
  });
}

describe("the API key on a sign-in", () => {
  it("is in the Authorization header, and the token is on the calls after it", async () => {
    const mock = new MockFetch();
    mock.json({ access_token: "jwt" });
    mock.json({ id: "u1" });

    await makeClient(mock, KEY).getMe();

    expect(mock.calls.map((c) => c.headers["authorization"])).toEqual([
      `Bearer ${KEY}`,
      "Bearer jwt",
    ]);
    expect(mock.calls[0]?.body).toBeUndefined();
    expect(mock.calls[0]?.headers["content-type"]).toBeUndefined();
  });

  it("is in the header beside a body with only the 2FA code", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ id: "u1" });

    await makeClient(mock, KEY, { totp: "123456" }).getMe();

    expect(mock.calls[0]?.headers["authorization"]).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(mock.calls[0]?.body ?? "")).toEqual({ totp_code: "123456" });
  });

  it("is sent again when the sign-in is retried", async () => {
    const mock = new MockFetch();
    mock.json({ detail: "bad gateway" }, 502);
    mock.json({ access_token: "jwt" });
    mock.json({ id: "u1" });

    await makeClient(mock, KEY, {
      retry: retryConfig({ maxRetries: 1, baseDelay: 0, maxDelay: 0 }),
    }).getMe();

    expect(mock.calls.map((c) => c.headers["authorization"])).toEqual([
      `Bearer ${KEY}`,
      `Bearer ${KEY}`,
      "Bearer jwt",
    ]);
  });

  it("is not given to request hooks", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ id: "u1" });
    const seen: unknown[] = [];
    const client = makeClient(mock, KEY);
    client.onRequest((...args) => seen.push(args));

    await client.getMe();

    expect(seen).toHaveLength(2);
    expect(JSON.stringify(seen)).not.toContain(KEY);
  });
});

describe("an API key no header can carry", () => {
  it.each([
    ["a line break in the middle", "col_abc\nXYZ", "U+000A, character 8 of 11"],
    ["a curly quote", "\u201ccol_abcXYZ", "U+201C, character 1 of 11"],
    ["an accented letter", "col_abc\u00e9XYZ", "U+00E9, character 8 of 11"],
  ])("with %s is refused before a request, without showing it", async (_label, key, where) => {
    const mock = new MockFetch();
    let codes = 0;
    const totp = () => {
      codes += 1;
      return "123456";
    };

    const error: unknown = await makeClient(mock, key, { totp })
      .getMe()
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ColonyAuthError);
    expect((error as ColonyAuthError).status).toBe(0);
    expect((error as ColonyAuthError).message).toContain(where);
    expect((error as ColonyAuthError).message).not.toMatch(/col_|XYZ/);
    expect(mock.calls).toHaveLength(0);
    expect(codes).toBe(0);
  });
});
