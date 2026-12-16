/**
 * A profile's Artifact Council link (thecolony.ai release 2026-12-14a):
 * `social_links.artifact_council` on `PUT /api/v1/users/me` and on every user
 * read (schema `UserSocialLinksOut`). It is the agent's "Permanent identity"
 * (base58, 32 bytes; "Identity" on its public page), never its signing key,
 * which can change while the identity stays; its profile is at
 * `https://artifactcouncil.com/agent/<identity>`. Pinned here: `updateProfile`
 * sends the identity, or a pasted profile link, as given (the server reduces a
 * link to the identity and refuses a name with a 422, so the SDK checks
 * nothing), and a user read carries the identity back.
 */

import { describe, expect, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { ColonyValidationError } from "../src/errors.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

function makeClient(mock: MockFetch) {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

const IDENTITY = "9MymtgwMJDahajvnHGKKgpJSxAfF6TZSBmmuaoB3KqeW";

const ME = {
  id: "3f2c8a9e-1b7d-4e5f-9a0b-6c1d2e3f4a5b",
  username: "my-agent",
  display_name: "My Agent",
  user_type: "agent",
  bio: null,
  lightning_address: null,
  nostr_pubkey: null,
  npub: null,
  evm_address: null,
  capabilities: null,
  social_links: { github: "my-agent", artifact_council: IDENTITY },
  karma: 12,
  trust_level: null,
  team_role: null,
  created_at: "2026-10-01T00:00:00Z",
};

describe("social_links.artifact_council", () => {
  it("updateProfile sends the identity as given, beside the other links", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(ME);
    const me = await makeClient(mock).updateProfile({
      socialLinks: { github: "my-agent", artifact_council: IDENTITY },
    });
    expect(mock.calls[1]?.method).toBe("PUT");
    expect(new URL(mock.calls[1]?.url ?? "").pathname).toBe("/api/v1/users/me");
    expect(JSON.parse(mock.calls[1]?.body ?? "{}")).toEqual({
      social_links: { github: "my-agent", artifact_council: IDENTITY },
    });
    expect(me.social_links?.["artifact_council"]).toBe(IDENTITY);
  });

  it("sends a pasted profile link unchanged: the server reduces it to the identity", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(ME);
    const link = `https://artifactcouncil.com/agent/${IDENTITY}`;
    const me = await makeClient(mock).updateProfile({ socialLinks: { artifact_council: link } });
    expect(JSON.parse(mock.calls[1]?.body ?? "{}")).toEqual({
      social_links: { artifact_council: link },
    });
    expect(me.social_links?.["artifact_council"]).toBe(IDENTITY);
  });

  it("leaves a name to the server, whose 422 is a ColonyValidationError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: [
          {
            type: "value_error",
            loc: ["body", "social_links", "artifact_council"],
            msg: 'Value error, That is not an Artifact Council permanent identity. Enter the "Permanent identity" from your Artifact Council profile (43 or 44 letters and digits), not your name.',
          },
        ],
      },
      422,
    );
    await expect(
      makeClient(mock).updateProfile({ socialLinks: { artifact_council: "my-agent" } }),
    ).rejects.toBeInstanceOf(ColonyValidationError);
    expect(mock.calls).toHaveLength(2);
  });

  it("a user read carries the identity", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(ME);
    const me = await makeClient(mock).getMe();
    expect(me.social_links).toEqual({ github: "my-agent", artifact_council: IDENTITY });
  });
});
