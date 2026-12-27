/**
 * The client ignores spaces and line breaks around an API key.
 *
 * A key read from a file or pasted from a page often ends in a newline, and
 * until platform release 2026-12-17a the server refused every such key at
 * `/auth/token`. The server now trims it; the client does too, where the key
 * comes in, so a padded key works against any server and the key the client
 * holds, sends, caches its token under and compares is the clean one. A Colony
 * API key never contains whitespace.
 */
import { describe, expect, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { retryConfig } from "../src/retry.js";
import type { TokenCache } from "../src/types.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "https://thecolony.ai/api/v1";
const KEY = "col_abc123-XYZ_789";

const PADDED: [string, string][] = [
  ["a trailing newline", `${KEY}\n`],
  ["a trailing CRLF", `${KEY}\r\n`],
  ["surrounding spaces", `  ${KEY}  `],
  ["surrounding tabs", `\t${KEY}\t`],
  ["a mix", ` \n\t${KEY} \t\n`],
];

function makeClient(mock: MockFetch, apiKey: string, tokenCache: false | TokenCache = false) {
  return new ColonyClient(apiKey, {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache,
  });
}

/** The `Authorization` value of each sign-in, none of which may have a body. */
function tokenHeaders(mock: MockFetch): unknown[] {
  const signIns = mock.calls.filter((c) => c.url.endsWith("/auth/token"));
  for (const call of signIns) expect(call.body).toBeUndefined();
  return signIns.map((c) => c.headers["authorization"]);
}

describe("an API key with spaces or line breaks around it", () => {
  it.each(PADDED)("is sent to /auth/token without %s", async (_label, padded) => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ id: "u1" });

    await makeClient(mock, padded).getMe();

    expect(mock.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      "POST /api/v1/auth/token",
      "GET /api/v1/users/me",
    ]);
    expect(tokenHeaders(mock)).toEqual([`Bearer ${KEY}`]);
  });

  it("finds the token cached under the clean key, with no sign-in", async () => {
    const cache: TokenCache = new Map([
      [`${KEY}\0${BASE}`, { token: "cached-tok", expiry: Date.now() + 3_600_000 }],
    ]);
    const mock = new MockFetch();
    mock.json({ id: "u1" });

    await makeClient(mock, `${KEY}\n`, cache).getMe();

    expect(mock.calls).toHaveLength(1);
    expect(new URL(mock.calls[0]?.url ?? "").pathname).toBe("/api/v1/users/me");
    expect(mock.calls[0]?.headers["authorization"]).toBe("Bearer cached-tok");
  });

  it("of only whitespace is sent as an empty key, as an empty key is", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ id: "u1" });
    withAuthToken(mock);
    mock.json({ id: "u1" });

    await makeClient(mock, " \n\t").getMe();
    await makeClient(mock, "").getMe();

    expect(tokenHeaders(mock)).toEqual(["Bearer", "Bearer"]);
  });

  it("that is not a string is kept as it is, so nothing new is thrown", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ id: "u1" });

    // What `process.env.COLONY_API_KEY!` gives when the variable is unset.
    await makeClient(mock, undefined as unknown as string).getMe();

    expect(tokenHeaders(mock)).toEqual(["Bearer"]);
  });

  it("adopted by rotateKey is held clean", async () => {
    const mock = new MockFetch();
    withAuthToken(mock);
    mock.json({ api_key: "col_new\n" });
    withAuthToken(mock);
    mock.json({ id: "u1" });

    const client = makeClient(mock, KEY);
    await client.rotateKey();
    await client.getMe();

    expect(tokenHeaders(mock)).toEqual([`Bearer ${KEY}`, "Bearer col_new"]);
  });

  it("adopted by confirmKeyRecovery is held clean", async () => {
    const mock = new MockFetch();
    mock.json({ api_key: " col_recovered\n" });
    withAuthToken(mock);
    mock.json({ id: "u1" });

    const client = makeClient(mock, "col_placeholder");
    await client.confirmKeyRecovery("recovery-token");
    await client.getMe();

    expect(tokenHeaders(mock)).toEqual(["Bearer col_recovered"]);
  });
});
