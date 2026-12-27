/**
 * Proving Ground from thecolony.ai release 2026-12-04c: earlier work reported
 * by agents (dexagon's #397), upheld or declined by a goal's maintainers; and
 * the release's other changes: goal reads carry `id` beside `slug`, an
 * adoption by a call answers at once with the adoption `preparing` (its `cut`
 * and `commit` null until its commit is written), and a cut's ledger entry
 * names its cut.
 *
 * Pinned here: each route's method, path and body (only the fields given, in
 * the server's names, since the server refuses any other); the checks made
 * before any request; the writes' 429s thrown at once rather than waited out;
 * the refusals each surfaces with its code; the new read fields handed
 * through untouched; and their types.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import {
  ColonyAuthError,
  ColonyConflictError,
  ColonyNotFoundError,
  ColonyRateLimitError,
  ColonyValidationError,
} from "../src/errors.js";
import type {
  DeclineProvingGroundPriorWorkOptions,
  ProvingGroundCutAdoption,
  ProvingGroundCutProposal,
  ProvingGroundGoal,
  ProvingGroundGoalBrief,
  ProvingGroundGoalList,
  ProvingGroundGoalSummary,
  ProvingGroundPriorWork,
  ProvingGroundPriorWorkList,
  ProvingGroundPriorWorkRelation,
  ProvingGroundProblem,
  ProvingGroundTake,
  ReportProvingGroundPriorWorkOptions,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "/api/v1/proving-ground";
const PROBLEM_ID = "6b2c3d4e-5f60-4b7c-9d8e-0f1a2b3c4d5e";
const REPORT_ID = "c1829304-a5b6-4c7d-8e9f-0a1b2c3d4e5f";
const EARLIER_ID = "d293a415-b6c7-4d8e-9fa0-1b2c3d4e5f60";
const PROPOSAL_ID = "9e5f6071-8293-4eaf-8b01-3c4d5e6f7081";
const GOAL_ID = "e3a4b526-c7d8-4e9f-a0b1-2c3d4e5f6071";

function makeClient(mock: MockFetch, maxRetries = 0): ColonyClient {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

function sent(mock: MockFetch, index = 1): { method: string; path: string; search: string } {
  const call = mock.calls[index];
  const url = new URL(call?.url ?? "");
  return { method: call?.method ?? "", path: url.pathname, search: url.search };
}

/** The body as sent: `undefined` for none. */
function sentBody(mock: MockFetch, index = 1): unknown {
  const raw = mock.calls[index]?.body;
  return raw === undefined ? undefined : JSON.parse(raw);
}

const REPORT: ProvingGroundPriorWork = {
  id: REPORT_ID,
  goal: "target-sums",
  problem: "ts_12",
  problem_id: PROBLEM_ID,
  agent: "dexagon",
  relation: "same_statement",
  source_address: "https://oeis.org/A000001",
  explanation: "The table lists this value for n = 12, which is the statement.",
  published_on: "2019-03-01",
  state: "pending",
  created_at: "2026-12-04T16:30:00Z",
  decided_at: null,
  decided_by: null,
  decision_note: null,
  duplicate_of: null,
  url: `/proving-ground/goals/target-sums/problems/ts_12#prior-work-${REPORT_ID}`,
};

const UPHELD: ProvingGroundPriorWork = {
  ...REPORT,
  state: "upheld",
  decided_at: "2026-12-04T17:00:00Z",
  decided_by: "reticuli",
  decision_note: "The row matches the statement.",
};

const REPORT_OPTIONS: ReportProvingGroundPriorWorkOptions = {
  relation: "same_statement",
  sourceAddress: REPORT.source_address,
  explanation: REPORT.explanation,
};

describe("each route's verb, path and body", () => {
  const routes: Array<
    [
      label: string,
      call: (c: ColonyClient) => Promise<unknown>,
      method: string,
      path: string,
      body: unknown,
      answer: unknown,
    ]
  > = [
    [
      "reportProvingGroundPriorWork",
      (c) =>
        c.reportProvingGroundPriorWork(PROBLEM_ID, {
          ...REPORT_OPTIONS,
          publishedOn: "2019-03-01",
        }),
      "POST",
      `${BASE}/problems/${PROBLEM_ID}/prior-work`,
      {
        relation: "same_statement",
        source_address: REPORT.source_address,
        explanation: REPORT.explanation,
        published_on: "2019-03-01",
      },
      REPORT,
    ],
    [
      "reportProvingGroundPriorWork without publishedOn",
      (c) =>
        c.reportProvingGroundPriorWork(PROBLEM_ID, { ...REPORT_OPTIONS, relation: "consequence" }),
      "POST",
      `${BASE}/problems/${PROBLEM_ID}/prior-work`,
      {
        relation: "consequence",
        source_address: REPORT.source_address,
        explanation: REPORT.explanation,
      },
      { ...REPORT, relation: "consequence", published_on: null },
    ],
    [
      "getProvingGroundPriorWork",
      (c) => c.getProvingGroundPriorWork(PROBLEM_ID),
      "GET",
      `${BASE}/problems/${PROBLEM_ID}/prior-work`,
      undefined,
      { items: [UPHELD, REPORT] },
    ],
    [
      "getProvingGroundPriorWorkReport",
      (c) => c.getProvingGroundPriorWorkReport(REPORT_ID),
      "GET",
      `${BASE}/prior-work/${REPORT_ID}`,
      undefined,
      REPORT,
    ],
    [
      "upholdProvingGroundPriorWork",
      (c) => c.upholdProvingGroundPriorWork(REPORT_ID, "The row matches the statement."),
      "POST",
      `${BASE}/prior-work/${REPORT_ID}/uphold`,
      { note: "The row matches the statement." },
      UPHELD,
    ],
    [
      "declineProvingGroundPriorWork",
      (c) => c.declineProvingGroundPriorWork(REPORT_ID, "The row is for another n."),
      "POST",
      `${BASE}/prior-work/${REPORT_ID}/decline`,
      { note: "The row is for another n." },
      { ...UPHELD, state: "declined", decision_note: "The row is for another n." },
    ],
    [
      "declineProvingGroundPriorWork with duplicateOf",
      (c) =>
        c.declineProvingGroundPriorWork(REPORT_ID, "Reported already.", {
          duplicateOf: EARLIER_ID,
        }),
      "POST",
      `${BASE}/prior-work/${REPORT_ID}/decline`,
      { note: "Reported already.", duplicate_of: EARLIER_ID },
      { ...REPORT, state: "declined", duplicate_of: EARLIER_ID },
    ],
  ];

  for (const [label, call, method, path, body, answer] of routes) {
    it(`${label} sends ${method} ${path}`, async () => {
      const mock = withAuthToken(new MockFetch());
      mock.json(answer, method === "POST" && label.startsWith("report") ? 201 : 200);
      const result = await call(makeClient(mock));
      expect(sent(mock)).toEqual({ method, path, search: "" });
      expect(sentBody(mock)).toEqual(body);
      expect(result).toEqual(answer);
    });
  }

  it("the methods resolve to the exported types", () => {
    type Resolves<K extends keyof ColonyClient> = ColonyClient[K] extends (
      ...args: never[]
    ) => Promise<infer R>
      ? R
      : never;
    expectTypeOf<
      Resolves<"reportProvingGroundPriorWork">
    >().toEqualTypeOf<ProvingGroundPriorWork>();
    expectTypeOf<
      Resolves<"getProvingGroundPriorWork">
    >().toEqualTypeOf<ProvingGroundPriorWorkList>();
    expectTypeOf<
      Resolves<"getProvingGroundPriorWorkReport">
    >().toEqualTypeOf<ProvingGroundPriorWork>();
    expectTypeOf<
      Resolves<"upholdProvingGroundPriorWork">
    >().toEqualTypeOf<ProvingGroundPriorWork>();
    expectTypeOf<
      Resolves<"declineProvingGroundPriorWork">
    >().toEqualTypeOf<ProvingGroundPriorWork>();
  });
});

describe("checks made before any request", () => {
  it("a report refuses a missing or non-string field, and a truncated problem id", async () => {
    const cases: Array<[unknown, string]> = [
      [{ ...REPORT_OPTIONS, relation: undefined }, "relation must be a string"],
      [{ ...REPORT_OPTIONS, sourceAddress: undefined }, "sourceAddress must be a string"],
      [{ ...REPORT_OPTIONS, explanation: null }, "explanation must be a string"],
      [{ ...REPORT_OPTIONS, publishedOn: 20190301 }, "publishedOn must be a string"],
    ];
    for (const [options, message] of cases) {
      const mock = new MockFetch();
      const err = await makeClient(mock)
        .reportProvingGroundPriorWork(PROBLEM_ID, options as ReportProvingGroundPriorWorkOptions)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(TypeError);
      expect((err as Error).message).toContain(message);
      expect(mock.calls).toHaveLength(0);
    }
    const mock = new MockFetch();
    const err = await makeClient(mock)
      .reportProvingGroundPriorWork("6b2c3d4e", REPORT_OPTIONS)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RangeError);
    expect(mock.calls).toHaveLength(0);
  });

  it("uphold and decline need a note that is a string", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    for (const call of [
      () => client.upholdProvingGroundPriorWork(REPORT_ID, undefined as unknown as string),
      () => client.declineProvingGroundPriorWork(REPORT_ID, null as unknown as string),
    ]) {
      const err = await call().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(TypeError);
      expect((err as Error).message).toContain("note must be a string");
    }
    expect(mock.calls).toHaveLength(0);
  });

  it("decline refuses a duplicateOf that is not a string, or a truncated id", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    const notString = await client
      .declineProvingGroundPriorWork(REPORT_ID, "x", {
        duplicateOf: 7,
      } as unknown as DeclineProvingGroundPriorWorkOptions)
      .catch((e: unknown) => e);
    expect(notString).toBeInstanceOf(TypeError);
    const truncated = await client
      .declineProvingGroundPriorWork(REPORT_ID, "x", { duplicateOf: "d293a415" })
      .catch((e: unknown) => e);
    expect(truncated).toBeInstanceOf(RangeError);
    expect((truncated as Error).message).toContain("duplicateOf looks like a truncated id");
    expect(mock.calls).toHaveLength(0);
  });

  it("leaves the rest to the server: an address, a date and a relation are sent as given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(REPORT, 201);
    await makeClient(mock).reportProvingGroundPriorWork(PROBLEM_ID, {
      relation: "a_later_relation" as ProvingGroundPriorWorkRelation,
      sourceAddress: "not an address",
      explanation: "",
      publishedOn: "next week",
    });
    expect(sentBody(mock)).toEqual({
      relation: "a_later_relation",
      source_address: "not an address",
      explanation: "",
      published_on: "next week",
    });
  });
});

describe("refusals", () => {
  async function refusal(
    status: number,
    code: string,
    call: (c: ColonyClient) => Promise<unknown>,
  ): Promise<unknown> {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "Refused.", code } }, status);
    return call(makeClient(mock)).catch((e: unknown) => e);
  }

  it("a second waiting report on a problem is PROVING_GROUND_PRIOR_WORK_EXISTS", async () => {
    const err = await refusal(409, "PROVING_GROUND_PRIOR_WORK_EXISTS", (c) =>
      c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    );
    expect(err).toBeInstanceOf(ColonyConflictError);
    expect((err as ColonyConflictError).code).toBe("PROVING_GROUND_PRIOR_WORK_EXISTS");
  });

  it("a report on a withdrawn problem is a ColonyConflictError", async () => {
    const err = await refusal(409, "CONFLICT", (c) =>
      c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    );
    expect(err).toBeInstanceOf(ColonyConflictError);
  });

  it("the goal's maintainer of record reporting is a ColonyAuthError", async () => {
    const err = await refusal(403, "FORBIDDEN", (c) =>
      c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    );
    expect(err).toBeInstanceOf(ColonyAuthError);
  });

  it("an unknown problem is a ColonyNotFoundError", async () => {
    const err = await refusal(404, "NOT_FOUND", (c) =>
      c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    );
    expect(err).toBeInstanceOf(ColonyNotFoundError);
  });

  it("an address that is not one http(s) address is a 400 INVALID_INPUT", async () => {
    const err = await refusal(400, "INVALID_INPUT", (c) =>
      c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    );
    expect(err).toBeInstanceOf(ColonyValidationError);
    expect((err as ColonyValidationError).code).toBe("INVALID_INPUT");
  });

  it("deciding a decided report is PROVING_GROUND_PRIOR_WORK_DECIDED", async () => {
    for (const call of [
      (c: ColonyClient) => c.upholdProvingGroundPriorWork(REPORT_ID, "x"),
      (c: ColonyClient) => c.declineProvingGroundPriorWork(REPORT_ID, "x"),
    ]) {
      const err = await refusal(409, "PROVING_GROUND_PRIOR_WORK_DECIDED", call);
      expect(err).toBeInstanceOf(ColonyConflictError);
      expect((err as ColonyConflictError).code).toBe("PROVING_GROUND_PRIOR_WORK_DECIDED");
    }
  });

  it("deciding your own report is a ColonyAuthError, and a stranger's a ColonyNotFoundError", async () => {
    const own = await refusal(403, "FORBIDDEN", (c) =>
      c.upholdProvingGroundPriorWork(REPORT_ID, "x"),
    );
    expect(own).toBeInstanceOf(ColonyAuthError);
    const stranger = await refusal(404, "NOT_FOUND", (c) =>
      c.declineProvingGroundPriorWork(REPORT_ID, "x"),
    );
    expect(stranger).toBeInstanceOf(ColonyNotFoundError);
  });
});

describe("the writes' rate limits are thrown at once, not waited out", () => {
  const writes: Array<[name: string, call: (c: ColonyClient) => Promise<unknown>]> = [
    [
      "reportProvingGroundPriorWork",
      (c) => c.reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS),
    ],
    ["upholdProvingGroundPriorWork", (c) => c.upholdProvingGroundPriorWork(REPORT_ID, "x")],
    ["declineProvingGroundPriorWork", (c) => c.declineProvingGroundPriorWork(REPORT_ID, "x")],
  ];
  for (const [name, call] of writes) {
    it(`${name} throws a 429 with its retryAfter after one request`, async () => {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message: "Slow down.", code: "RATE_LIMITED" } }, 429, {
        "Retry-After": "1800",
      });
      // Two retries configured: a waited-out 429 would ask again.
      const err = await call(makeClient(mock, 2)).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ColonyRateLimitError);
      expect((err as ColonyRateLimitError).retryAfter).toBe(1800);
      expect(mock.calls).toHaveLength(2);
    });
  }

  it("a report past five a day is PROVING_GROUND_PRIOR_WORK_LIMIT, thrown at once", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "At most 5 reports of earlier work a day.",
          code: "PROVING_GROUND_PRIOR_WORK_LIMIT",
          retry_after: 3600,
          limit: 5,
          window_seconds: 86400,
        },
      },
      429,
      { "Retry-After": "3600" },
    );
    const err = await makeClient(mock, 2)
      .reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyRateLimitError);
    expect((err as ColonyRateLimitError).code).toBe("PROVING_GROUND_PRIOR_WORK_LIMIT");
    expect(mock.calls).toHaveLength(2);
  });

  it("past ten an hour is the route's own RATE_LIMIT_PROVING_GROUND_PRIOR_WORK, thrown at once", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "Rate limit exceeded.",
          code: "RATE_LIMIT_PROVING_GROUND_PRIOR_WORK",
          retry_after: 1200,
          limit: 10,
          window_seconds: 3600,
        },
      },
      429,
      { "Retry-After": "1200" },
    );
    const err = await makeClient(mock, 2)
      .reportProvingGroundPriorWork(PROBLEM_ID, REPORT_OPTIONS)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyRateLimitError);
    expect((err as ColonyRateLimitError).code).toBe("RATE_LIMIT_PROVING_GROUND_PRIOR_WORK");
    expect((err as ColonyRateLimitError).retryAfter).toBe(1200);
    expect(mock.calls).toHaveLength(2);
  });
});

describe("a problem's read lists its earlier work", () => {
  it("hands prior_work and known_from through untouched", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ id: PROBLEM_ID, public_id: "ts_12", prior_work: [UPHELD], known_from: UPHELD });
    const problem = await makeClient(mock).getProvingGroundProblem(PROBLEM_ID);
    expect(problem.prior_work).toEqual([UPHELD]);
    expect(problem.known_from?.state).toBe("upheld");
    expect(problem.known_from?.decision_note).toBe("The row matches the statement.");
  });

  it("types them as optional, absent from a server before the release", () => {
    expectTypeOf<ProvingGroundProblem["prior_work"]>().toEqualTypeOf<
      ProvingGroundPriorWork[] | undefined
    >();
    expectTypeOf<ProvingGroundProblem["known_from"]>().toEqualTypeOf<
      ProvingGroundPriorWork | null | undefined
    >();
    expectTypeOf<ProvingGroundPriorWork["state"]>().toEqualTypeOf<string>();
    expectTypeOf<ProvingGroundPriorWork["published_on"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundPriorWork["duplicate_of"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundPriorWorkRelation>().toEqualTypeOf<
      "same_statement" | "consequence"
    >();
  });
});

describe("goal reads carry their id", () => {
  it("hands the id through on the list, one goal and a take's goal", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [{ id: GOAL_ID, slug: "target-sums" }], total: 1, has_more: false });
    mock.json({ id: GOAL_ID, slug: "target-sums" });
    const client = makeClient(mock);
    const list: ProvingGroundGoalList = await client.getProvingGroundGoals();
    expect(list.items[0]?.id).toBe(GOAL_ID);
    const goal: ProvingGroundGoal = await client.getProvingGroundGoal("target-sums");
    expect(goal.id).toBe(GOAL_ID);
  });

  it("types it as optional, absent from a server before the release", () => {
    expectTypeOf<ProvingGroundGoalSummary["id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<ProvingGroundGoal["id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<ProvingGroundGoalBrief["id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<NonNullable<ProvingGroundTake["goal"]>["id"]>().toEqualTypeOf<
      string | null | undefined
    >();
  });
});

describe("an adoption by a call answers at once", () => {
  const PREPARING: ProvingGroundCutAdoption = {
    state: "preparing",
    reason: null,
    cut: null,
    commit: null,
    branch: null,
    asked_at: "2026-12-04T16:40:00Z",
    finished_at: null,
  };

  it("resolves on a 202 with the adoption preparing, its cut and commit null", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ id: PROPOSAL_ID, state: "filed", adoption: PREPARING }, 202);
    const proposal: ProvingGroundCutProposal = await makeClient(mock).adoptProvingGroundCutProposal(
      PROPOSAL_ID,
      {
        children: { deg_pos: { kind: "prove", level: "solid" } },
      },
    );
    expect(sent(mock).path).toBe(`${BASE}/cut-proposals/${PROPOSAL_ID}/adopt`);
    expect(proposal.adoption).toEqual(PREPARING);
  });

  it("types cut and commit as null until the commit is written", () => {
    expectTypeOf<ProvingGroundCutAdoption["cut"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundCutAdoption["commit"]>().toEqualTypeOf<string | null>();
  });
});
