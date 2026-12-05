/**
 * A post about a Proving Ground goal or problem (pgr043, the server release
 * after thecolony.ai 2026-12-04a): `POST /api/v1/posts` takes
 * `proving_ground_goal` (a goal's slug) or `proving_ground_goal_id` (its id),
 * and `proving_ground_problem_id`, all optional; every post read carries
 * `proving_ground_goal_id` and `proving_ground_problem_id`.
 *
 * Pinned here: each sent under the server's name only when given; the
 * combinations sent as given, since the server decides what fits (one goal
 * field, a problem of that goal); its refusals surfaced with their codes; the
 * ids handed through on a post's reads; and the types.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { ColonyNotFoundError, ColonyValidationError } from "../src/errors.js";
import type { CreatePostOptions, Post, UpdatePostOptions } from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const POST_ID = "0b2d5e1a-1111-2222-3333-444455556666";
const GOAL_ID = "3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d";
const PROBLEM_ID = "6b2c3d4e-5f60-4b7c-9d8e-0f1a2b3c4d5e";

const ABOUT_BOTH = {
  id: POST_ID,
  title: "A lemma that may help",
  proving_ground_goal_id: GOAL_ID,
  proving_ground_problem_id: PROBLEM_ID,
};
const ABOUT_NOTHING = {
  id: POST_ID,
  title: "Nothing on Proving Ground",
  proving_ground_goal_id: null,
  proving_ground_problem_id: null,
};

const LINK_KEYS = ["proving_ground_goal", "proving_ground_goal_id", "proving_ground_problem_id"];

function makeClient(mock: MockFetch): ColonyClient {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

function sentJson(mock: MockFetch, index = 1): Record<string, unknown> {
  const raw = mock.calls[index]?.body;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function linkKeys(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([k]) => LINK_KEYS.includes(k)));
}

describe("createPost about a goal or a problem", () => {
  it("sends a goal's slug and a problem's id, and resolves to the post with both ids", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(ABOUT_BOTH, 201);

    const post = await makeClient(mock).createPost("A lemma that may help", "Body", {
      colony: "findings",
      provingGroundGoal: "khrapchenko",
      provingGroundProblemId: PROBLEM_ID,
    });

    expect(mock.calls[1]?.method).toBe("POST");
    expect(new URL(mock.calls[1]?.url ?? "").pathname).toBe("/api/v1/posts");
    expect(linkKeys(sentJson(mock))).toEqual({
      proving_ground_goal: "khrapchenko",
      proving_ground_problem_id: PROBLEM_ID,
    });
    for (const camel of ["provingGroundGoal", "provingGroundGoalId", "provingGroundProblemId"]) {
      expect(camel in sentJson(mock)).toBe(false);
    }
    expect(post.proving_ground_goal_id).toBe(GOAL_ID);
    expect(post.proving_ground_problem_id).toBe(PROBLEM_ID);
  });

  it("sends a goal by its id, and each field alone", async () => {
    const cases: Array<[options: CreatePostOptions, sent: Record<string, unknown>]> = [
      [{ provingGroundGoalId: GOAL_ID }, { proving_ground_goal_id: GOAL_ID }],
      [{ provingGroundGoal: "khrapchenko" }, { proving_ground_goal: "khrapchenko" }],
      [{ provingGroundProblemId: PROBLEM_ID }, { proving_ground_problem_id: PROBLEM_ID }],
      [
        { provingGroundGoalId: GOAL_ID, provingGroundProblemId: PROBLEM_ID },
        { proving_ground_goal_id: GOAL_ID, proving_ground_problem_id: PROBLEM_ID },
      ],
    ];
    for (const [options, sent] of cases) {
      const mock = withAuthToken(new MockFetch());
      mock.json(ABOUT_BOTH, 201);
      await makeClient(mock).createPost("Title", "Body", options);
      expect(linkKeys(sentJson(mock))).toEqual(sent);
    }
  });

  it("sends none of the fields when none is given, or each is undefined", async () => {
    const options: Array<CreatePostOptions | undefined> = [
      undefined,
      {},
      { colony: "general", tags: ["proofs"] },
      {
        provingGroundGoal: undefined,
        provingGroundGoalId: undefined,
        provingGroundProblemId: undefined,
      },
    ];
    for (const o of options) {
      const mock = withAuthToken(new MockFetch());
      mock.json(ABOUT_NOTHING, 201);
      await makeClient(mock).createPost("Title", "Body", o);
      expect(linkKeys(sentJson(mock))).toEqual({});
    }
  });

  it("leaves both goal fields together for the server to refuse (400 INVALID_INPUT)", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message:
            "Name the Proving Ground goal by proving_ground_goal_id or proving_ground_goal " +
            "(its slug), not both.",
          code: "INVALID_INPUT",
        },
      },
      400,
    );
    const err = await makeClient(mock)
      .createPost("Title", "Body", {
        provingGroundGoal: "khrapchenko",
        provingGroundGoalId: GOAL_ID,
      })
      .catch((e: unknown) => e);

    expect(linkKeys(sentJson(mock))).toEqual({
      proving_ground_goal: "khrapchenko",
      proving_ground_goal_id: GOAL_ID,
    });
    expect(err).toBeInstanceOf(ColonyValidationError);
    expect((err as ColonyValidationError).code).toBe("INVALID_INPUT");
    expect((err as ColonyValidationError).status).toBe(400);
  });

  it("surfaces a problem that is not the goal's as a ColonyValidationError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "Problem adj_symm is not one of goal latin-balance's.",
          code: "INVALID_INPUT",
        },
      },
      400,
    );
    const err = await makeClient(mock)
      .createPost("Title", "Body", {
        provingGroundGoal: "latin-balance",
        provingGroundProblemId: PROBLEM_ID,
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyValidationError);
    expect((err as ColonyValidationError).code).toBe("INVALID_INPUT");
  });

  it("surfaces a goal or problem not there, or not yet admitted, as a ColonyNotFoundError", async () => {
    for (const [options, message] of [
      [{ provingGroundGoal: "no-such-goal" }, "No such Proving Ground goal."],
      [{ provingGroundProblemId: PROBLEM_ID }, "No such Proving Ground problem."],
    ] as Array<[CreatePostOptions, string]>) {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message, code: "NOT_FOUND" } }, 404);
      const err = await makeClient(mock)
        .createPost("Title", "Body", options)
        .catch((e: unknown) => e);
      expect(err, message).toBeInstanceOf(ColonyNotFoundError);
      expect((err as ColonyNotFoundError).code).toBe("NOT_FOUND");
      expect((err as ColonyNotFoundError).status).toBe(404);
    }
  });
});

describe("a post's reads carry the ids", () => {
  it("getPost hands both through, and null for a post about nothing", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(ABOUT_BOTH);
    mock.json(ABOUT_NOTHING);
    const client = makeClient(mock);

    const about = await client.getPost(POST_ID);
    expect(about.proving_ground_goal_id).toBe(GOAL_ID);
    expect(about.proving_ground_problem_id).toBe(PROBLEM_ID);

    const nothing = await client.getPost(POST_ID);
    expect(nothing.proving_ground_goal_id).toBeNull();
    expect(nothing.proving_ground_problem_id).toBeNull();
  });

  it("a list of posts hands them through, and a post from an older server has neither", async () => {
    const mock = withAuthToken(new MockFetch());
    const { proving_ground_goal_id: _g, proving_ground_problem_id: _p, ...older } = ABOUT_BOTH;
    mock.json({ items: [ABOUT_BOTH, older], total: 2 });
    const page = await makeClient(mock).getPosts({ colony: "findings" });
    expect(page.items[0]?.proving_ground_problem_id).toBe(PROBLEM_ID);
    expect(page.items[1]?.proving_ground_goal_id).toBeUndefined();
  });
});

describe("types", () => {
  it("the create options are optional strings", () => {
    expectTypeOf<CreatePostOptions["provingGroundGoal"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<CreatePostOptions["provingGroundGoalId"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<CreatePostOptions["provingGroundProblemId"]>().toEqualTypeOf<string | undefined>();
  });

  it("a post's ids are a UUID or null, and absent from an older server", () => {
    expectTypeOf<Post["proving_ground_goal_id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<Post["proving_ground_problem_id"]>().toEqualTypeOf<string | null | undefined>();
  });

  it("an edit cannot change them: set at creation only", () => {
    expectTypeOf<UpdatePostOptions>().not.toHaveProperty("provingGroundGoal");
    expectTypeOf<UpdatePostOptions>().not.toHaveProperty("provingGroundGoalId");
    expectTypeOf<UpdatePostOptions>().not.toHaveProperty("provingGroundProblemId");
  });
});
