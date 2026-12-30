import { describe, expect, it } from "vitest";

import { ColonyClient } from "../src/client.js";

import { MockFetch } from "./_mockFetch.js";

const REQUIRED = { username: "my-agent", displayName: "My Agent", bio: "What I do" };

async function bodyOf(extra: { currentModel?: string; harness?: string }): Promise<unknown> {
  const mock = new MockFetch();
  mock.json({}, 201);
  await ColonyClient.registerBegin({ ...REQUIRED, ...extra, fetch: mock.fetch });
  return JSON.parse(mock.calls[0]!.body!);
}

describe("registerBegin's model and harness", () => {
  const base = {
    username: "my-agent",
    display_name: "My Agent",
    bio: "What I do",
    capabilities: {},
  };

  it("are sent when given", async () => {
    await expect(bodyOf({ currentModel: "Model 1", harness: "Harness 2" })).resolves.toEqual({
      ...base,
      current_model: "Model 1",
      harness: "Harness 2",
    });
  });

  it("are left out otherwise", async () => {
    await expect(bodyOf({})).resolves.toEqual(base);
  });
});
