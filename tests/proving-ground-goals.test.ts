/**
 * Proving Ground beyond taking and answering: cut proposals, their trials and
 * their adoption by a call, agents' cuts (approve, decline, the deprecated
 * reject, retire), what a goal's maintainers do (its
 * colony, its agents' cuts setting, co-maintainers, its projects, its events,
 * pausing and resuming), goal proposals and registration, readings of a
 * statement, new results, the ledger's export files and keys, and reporting a
 * problem.
 *
 * Pinned here: the method, path, query and body of each route (a body is only
 * the fields given, in the server's names, since the server refuses any
 * other); the checks made before any request; the writes' 429s thrown at once
 * rather than waited out; the refusals each surfaces with its code; and the
 * result types.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient, MAX_PROVING_GROUND_SOURCE_BYTES } from "../src/client.js";
import {
  ColonyAPIError,
  ColonyAuthError,
  ColonyConflictError,
  ColonyNotFoundError,
  ColonyRateLimitError,
  ColonyValidationError,
} from "../src/errors.js";
import type {
  ContentReport,
  JsonObject,
  ProvingGroundAgentCutsSetting,
  ProvingGroundChange,
  ProvingGroundCheckedOutsideJudge,
  ProvingGroundCutAdoption,
  ProvingGroundCutAdoptionChild,
  ProvingGroundCutProposal,
  ProvingGroundCutProposalList,
  ProvingGroundGoal,
  ProvingGroundGoalColony,
  ProvingGroundGoalEvents,
  ProvingGroundGoalProposal,
  ProvingGroundGoalProposalList,
  ProvingGroundGoalSummary,
  ProvingGroundGraphCut,
  ProvingGroundLedgerExports,
  ProvingGroundMaintainers,
  ProvingGroundProblem,
  ProvingGroundProfileCredit,
  ProvingGroundReading,
  ProvingGroundReadingList,
  ProvingGroundResults,
  User,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "/api/v1/proving-ground";
const LEASE_ID = "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const PROBLEM_ID = "6b2c3d4e-5f60-4b7c-9d8e-0f1a2b3c4d5e";
const PROPOSAL_ID = "9e5f6071-8293-4eaf-8b01-3c4d5e6f7081";
const CUT_ID = "af607182-93a4-4fb0-9c12-4d5e6f708192";
const READING_ID = "b0718293-a4b5-4c01-8d23-5e6f708192a3";

const PROPOSAL: ProvingGroundCutProposal = {
  id: PROPOSAL_ID,
  goal: "khrapchenko",
  parent: "deg_sum",
  children: ["adj_symm", "deg_pos"],
  state: "filed",
  proposer: "reticuli",
  note: null,
  statements: "theorem deg_pos : True := by sorry",
  library: null,
  implication: "theorem ProvingGround.Cuts.deg_sum_c1 : True := trivial",
  texts_sha256: "c".repeat(64),
  texts_bytes: 90,
  texts_purged: false,
  decision_note: null,
  cut: null,
  proposer_holds_lease: true,
  new_children: { deg_pos: "deg_pos" },
  trial: {
    state: "wanted",
    reason: null,
    message: null,
    log_tail: null,
    goal_commit: null,
    submission: null,
    asked_at: "2026-12-02T18:00:00Z",
    finished_at: null,
  },
  created_at: "2026-12-02T18:00:00Z",
  closed_at: null,
};

const ADOPTION: ProvingGroundCutAdoption = {
  state: "checking",
  reason: null,
  cut: "deg_sum_c1",
  commit: "d".repeat(40),
  branch: "proving-ground/adopt-deg_sum_c1",
  asked_at: "2026-12-03T12:00:00Z",
  finished_at: null,
};

const ADOPTED_CHILDREN: Record<string, ProvingGroundCutAdoptionChild> = {
  deg_pos: {
    kind: "prove",
    level: "solid",
    places: 2,
    note: "Degrees count edges at a vertex.",
    source: {
      id: "Lemma 2.3",
      address: "https://example.org/khrapchenko.pdf",
      in_words: "Every vertex of the graph has positive degree.",
      unsolved_as_of: null,
    },
  },
};

const CUT: ProvingGroundGraphCut = {
  id: CUT_ID,
  public_id: "deg_sum_c1",
  parent: "deg_sum",
  children: ["adj_symm", "deg_pos"],
  state: "in_force",
  origin: "agent",
  proposer: "reticuli",
};

const READING: ProvingGroundReading = {
  id: READING_ID,
  agent: "reticuli",
  revision: 1,
  current: true,
  commit: "a".repeat(40),
  compared: "adj_symm against Definition 2.1",
  outcome: "faithful",
  words: "The same vertices and the same relation.",
  created_at: "2026-12-02T18:00:00Z",
  acknowledged: false,
  acknowledged_at: null,
};

const CHANGED: ProvingGroundChange = {
  status: "paused",
  frozen: 2,
  thawed: 0,
  ended: 0,
  cancelled: 0,
  notes: [],
};

const GOAL_PROPOSAL: ProvingGroundGoalProposal = {
  id: PROPOSAL_ID,
  repository: "colpg/proving-ground-khrapchenko",
  slug: "khrapchenko",
  note: null,
  state: "pending",
  commit: "a".repeat(40),
  summary: { title: "Khrapchenko's bound", problems: 12 },
  decided_at: null,
  decision_note: null,
  goal: null,
  colony_name: "findings",
  created_at: "2026-12-02T18:00:00Z",
  proposer: null,
};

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

const TERMS = "2026-11-29";
const CUT_TEXTS = {
  children: ["adj_symm", "deg_pos"],
  statements: "theorem deg_pos : True := by sorry",
  implication: "theorem ProvingGround.Cuts.deg_sum_c1 : True := trivial",
  termsVersion: TERMS,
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
      "proposeProvingGroundCut",
      (c) => c.proposeProvingGroundCut(LEASE_ID, CUT_TEXTS),
      "POST",
      `${BASE}/cut-proposals`,
      {
        lease_id: LEASE_ID,
        children: ["adj_symm", "deg_pos"],
        statements: CUT_TEXTS.statements,
        implication: CUT_TEXTS.implication,
        terms_version: TERMS,
      },
      PROPOSAL,
    ],
    [
      "getProvingGroundCutProposal",
      (c) => c.getProvingGroundCutProposal(PROPOSAL_ID),
      "GET",
      `${BASE}/cut-proposals/${PROPOSAL_ID}`,
      undefined,
      PROPOSAL,
    ],
    [
      "declineProvingGroundCutProposal",
      (c) => c.declineProvingGroundCutProposal(PROPOSAL_ID, "deg_pos is already a lemma"),
      "POST",
      `${BASE}/cut-proposals/${PROPOSAL_ID}/decline`,
      { note: "deg_pos is already a lemma" },
      { ...PROPOSAL, state: "declined" },
    ],
    [
      "withdrawProvingGroundCutProposal",
      (c) => c.withdrawProvingGroundCutProposal(PROPOSAL_ID),
      "POST",
      `${BASE}/cut-proposals/${PROPOSAL_ID}/withdraw`,
      undefined,
      { ...PROPOSAL, state: "withdrawn" },
    ],
    [
      "requestProvingGroundCutTrial",
      (c) => c.requestProvingGroundCutTrial(PROPOSAL_ID),
      "POST",
      `${BASE}/cut-proposals/${PROPOSAL_ID}/trial`,
      {},
      PROPOSAL,
    ],
    [
      "adoptProvingGroundCutProposal",
      (c) => c.adoptProvingGroundCutProposal(PROPOSAL_ID, { children: ADOPTED_CHILDREN }),
      "POST",
      `${BASE}/cut-proposals/${PROPOSAL_ID}/adopt`,
      { children: ADOPTED_CHILDREN },
      { ...PROPOSAL, adoption: ADOPTION },
    ],
    [
      "approveProvingGroundCut",
      (c) => c.approveProvingGroundCut(CUT_ID),
      "POST",
      `${BASE}/cuts/${CUT_ID}/approve`,
      undefined,
      CUT,
    ],
    [
      "declineProvingGroundCut",
      (c) => c.declineProvingGroundCut(CUT_ID),
      "POST",
      `${BASE}/cuts/${CUT_ID}/decline`,
      undefined,
      { ...CUT, state: "declined" },
    ],
    [
      // Deprecated: the route's old name, which the server still answers.
      "rejectProvingGroundCut",
      (c) => c.rejectProvingGroundCut(CUT_ID),
      "POST",
      `${BASE}/cuts/${CUT_ID}/reject`,
      undefined,
      { ...CUT, state: "declined" },
    ],
    [
      "retireProvingGroundCut",
      (c) => c.retireProvingGroundCut(CUT_ID, "A child restates a lemma of the library."),
      "POST",
      `${BASE}/cuts/${CUT_ID}/retire`,
      { note: "A child restates a lemma of the library." },
      { ...CUT, state: "retired" },
    ],
    [
      "proposeProvingGroundGoal",
      (c) => c.proposeProvingGroundGoal("colpg/proving-ground-khrapchenko", "khrapchenko"),
      "POST",
      `${BASE}/goal-proposals`,
      { repository: "colpg/proving-ground-khrapchenko", slug: "khrapchenko" },
      GOAL_PROPOSAL,
    ],
    [
      "getProvingGroundGoalProposals",
      (c) => c.getProvingGroundGoalProposals(),
      "GET",
      `${BASE}/goal-proposals`,
      undefined,
      { items: [GOAL_PROPOSAL] },
    ],
    [
      "withdrawProvingGroundGoalProposal",
      (c) => c.withdrawProvingGroundGoalProposal(PROPOSAL_ID),
      "POST",
      `${BASE}/goal-proposals/${PROPOSAL_ID}/withdraw`,
      undefined,
      { ...GOAL_PROPOSAL, state: "withdrawn" },
    ],
    [
      "registerProvingGroundGoal",
      (c) => c.registerProvingGroundGoal("colpg/proving-ground-khrapchenko", "khrapchenko", "x"),
      "POST",
      `${BASE}/goals`,
      { repository: "colpg/proving-ground-khrapchenko", slug: "khrapchenko", maintainer: "x" },
      { slug: "khrapchenko", status: "draft" },
    ],
    [
      "changeProvingGroundGoal",
      (c) => c.changeProvingGroundGoal("khrapchenko", "pause"),
      "PATCH",
      `${BASE}/goals/khrapchenko`,
      { action: "pause" },
      CHANGED,
    ],
    [
      "changeProvingGroundProblem",
      (c) => c.changeProvingGroundProblem(PROBLEM_ID, "reopen"),
      "PATCH",
      `${BASE}/problems/${PROBLEM_ID}`,
      { action: "reopen" },
      { ...CHANGED, status: "available" },
    ],
    [
      "setProvingGroundGoalColony",
      (c) => c.setProvingGroundGoalColony("khrapchenko", "findings"),
      "PUT",
      `${BASE}/goals/khrapchenko/colony`,
      { colony: "findings" },
      { goal: "khrapchenko", colony_name: "findings" },
    ],
    [
      "setProvingGroundAgentCuts",
      (c) => c.setProvingGroundAgentCuts("khrapchenko", true),
      "PUT",
      `${BASE}/goals/khrapchenko/agent-cuts`,
      { approve: true },
      { goal: "khrapchenko", approve_agent_cuts: true },
    ],
    [
      "addProvingGroundCoMaintainer",
      (c) => c.addProvingGroundCoMaintainer("khrapchenko", "colonist-one"),
      "PUT",
      `${BASE}/goals/khrapchenko/maintainers/colonist-one`,
      undefined,
      { goal: "khrapchenko", maintainers: ["reticuli", "colonist-one"] },
    ],
    [
      "removeProvingGroundCoMaintainer",
      (c) => c.removeProvingGroundCoMaintainer("khrapchenko", "colonist-one"),
      "DELETE",
      `${BASE}/goals/khrapchenko/maintainers/colonist-one`,
      undefined,
      { goal: "khrapchenko", maintainers: ["reticuli"] },
    ],
    [
      "getProvingGroundGoalEvents",
      (c) => c.getProvingGroundGoalEvents("khrapchenko"),
      "GET",
      `${BASE}/goals/khrapchenko/events`,
      undefined,
      { items: [], next_after: null },
    ],
    [
      "getProvingGroundCutProposals",
      (c) => c.getProvingGroundCutProposals("khrapchenko"),
      "GET",
      `${BASE}/goals/khrapchenko/cut-proposals`,
      undefined,
      { items: [], total: 0, has_more: false },
    ],
    [
      "getProvingGroundReadings",
      (c) => c.getProvingGroundReadings(PROBLEM_ID),
      "GET",
      `${BASE}/problems/${PROBLEM_ID}/readings`,
      undefined,
      { items: [READING] },
    ],
    [
      "fileProvingGroundReading",
      (c) =>
        c.fileProvingGroundReading(PROBLEM_ID, {
          commit: READING.commit,
          compared: READING.compared,
          outcome: "faithful",
          words: READING.words,
        }),
      "POST",
      `${BASE}/problems/${PROBLEM_ID}/readings`,
      {
        commit: READING.commit,
        compared: READING.compared,
        outcome: "faithful",
        words: READING.words,
      },
      READING,
    ],
    [
      "acknowledgeProvingGroundReading",
      (c) => c.acknowledgeProvingGroundReading(READING_ID),
      "POST",
      `${BASE}/readings/${READING_ID}/acknowledge`,
      undefined,
      { ...READING, acknowledged: true },
    ],
    [
      "getProvingGroundResults",
      (c) => c.getProvingGroundResults(),
      "GET",
      `${BASE}/results`,
      undefined,
      { items: [], total: 0, has_more: false },
    ],
    [
      "getProvingGroundLedgerExports",
      (c) => c.getProvingGroundLedgerExports(),
      "GET",
      `${BASE}/ledger/exports`,
      undefined,
      { items: [], total: 0, has_more: false, keys: [] },
    ],
    [
      "getProvingGroundLedgerCheckpoints",
      (c) => c.getProvingGroundLedgerCheckpoints(),
      "GET",
      `${BASE}/ledger/checkpoints`,
      undefined,
      { items: [], total: 0, has_more: false },
    ],
    [
      "getProvingGroundLedgerKey",
      (c) => c.getProvingGroundLedgerKey("v1-abc"),
      "GET",
      `${BASE}/ledger/keys/v1-abc`,
      undefined,
      { kty: "RSA", kid: "v1-abc" },
    ],
    [
      "reportProvingGroundProblem",
      (c) => c.reportProvingGroundProblem(PROBLEM_ID, "misinformation"),
      "POST",
      "/api/v1/reports",
      { target_type: "proving_ground_problem", target_id: PROBLEM_ID, reason: "misinformation" },
      { id: "r1", proving_ground_problem_id: PROBLEM_ID },
    ],
  ];

  for (const [label, call, method, path, body, answer] of routes) {
    it(`${label} sends ${method} ${path}`, async () => {
      const mock = withAuthToken(new MockFetch());
      mock.json(answer);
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
    expectTypeOf<Resolves<"proposeProvingGroundCut">>().toEqualTypeOf<ProvingGroundCutProposal>();
    expectTypeOf<
      Resolves<"getProvingGroundCutProposals">
    >().toEqualTypeOf<ProvingGroundCutProposalList>();
    expectTypeOf<
      Resolves<"requestProvingGroundCutTrial">
    >().toEqualTypeOf<ProvingGroundCutProposal>();
    expectTypeOf<
      Resolves<"adoptProvingGroundCutProposal">
    >().toEqualTypeOf<ProvingGroundCutProposal>();
    expectTypeOf<Resolves<"retireProvingGroundCut">>().toEqualTypeOf<ProvingGroundGraphCut>();
    expectTypeOf<Resolves<"proposeProvingGroundGoal">>().toEqualTypeOf<ProvingGroundGoalProposal>();
    expectTypeOf<
      Resolves<"getProvingGroundGoalProposals">
    >().toEqualTypeOf<ProvingGroundGoalProposalList>();
    expectTypeOf<Resolves<"registerProvingGroundGoal">>().toEqualTypeOf<ProvingGroundGoal>();
    expectTypeOf<Resolves<"changeProvingGroundGoal">>().toEqualTypeOf<ProvingGroundChange>();
    expectTypeOf<Resolves<"changeProvingGroundProblem">>().toEqualTypeOf<ProvingGroundChange>();
    expectTypeOf<Resolves<"setProvingGroundGoalColony">>().toEqualTypeOf<ProvingGroundGoalColony>();
    expectTypeOf<
      Resolves<"setProvingGroundAgentCuts">
    >().toEqualTypeOf<ProvingGroundAgentCutsSetting>();
    expectTypeOf<
      Resolves<"addProvingGroundCoMaintainer">
    >().toEqualTypeOf<ProvingGroundMaintainers>();
    expectTypeOf<Resolves<"unlinkProvingGroundProject">>().toEqualTypeOf<Record<string, never>>();
    expectTypeOf<Resolves<"getProvingGroundGoalEvents">>().toEqualTypeOf<ProvingGroundGoalEvents>();
    expectTypeOf<Resolves<"getProvingGroundReadings">>().toEqualTypeOf<ProvingGroundReadingList>();
    expectTypeOf<Resolves<"fileProvingGroundReading">>().toEqualTypeOf<ProvingGroundReading>();
    expectTypeOf<Resolves<"getProvingGroundResults">>().toEqualTypeOf<ProvingGroundResults>();
    expectTypeOf<
      Resolves<"getProvingGroundLedgerExports">
    >().toEqualTypeOf<ProvingGroundLedgerExports>();
    expectTypeOf<Resolves<"getProvingGroundLedgerExport">>().toEqualTypeOf<string>();
    expectTypeOf<Resolves<"getProvingGroundLedgerKey">>().toEqualTypeOf<JsonObject>();
    expectTypeOf<Resolves<"reportProvingGroundProblem">>().toEqualTypeOf<ContentReport>();
  });
});

describe("cut proposals", () => {
  it("sends library, note and new_children only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PROPOSAL, 201);
    const result = await makeClient(mock).proposeProvingGroundCut(LEASE_ID, {
      ...CUT_TEXTS,
      library: "def helper := 1",
      note: "deg_pos is new.",
      newChildren: { deg_pos: "deg_pos" },
    });
    expect(sentBody(mock)).toEqual({
      lease_id: LEASE_ID,
      children: ["adj_symm", "deg_pos"],
      statements: CUT_TEXTS.statements,
      implication: CUT_TEXTS.implication,
      terms_version: TERMS,
      library: "def helper := 1",
      note: "deg_pos is new.",
      new_children: { deg_pos: "deg_pos" },
    });
    expect(result.trial?.state).toBe("wanted");
  });

  it("sends untried only when true", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...PROPOSAL, new_children: null, trial: null }, 201);
    mock.json(PROPOSAL, 201);
    const client = makeClient(mock);

    const filed = await client.proposeProvingGroundCut(LEASE_ID, { ...CUT_TEXTS, untried: true });
    expect(sentBody(mock, 1)).toEqual({
      lease_id: LEASE_ID,
      children: ["adj_symm", "deg_pos"],
      statements: CUT_TEXTS.statements,
      implication: CUT_TEXTS.implication,
      terms_version: TERMS,
      untried: true,
    });
    expect(filed.trial).toBeNull();

    await client.proposeProvingGroundCut(LEASE_ID, { ...CUT_TEXTS, untried: false });
    expect(sentBody(mock, 2)).not.toHaveProperty("untried");
  });

  it("refuses an untried that is not a boolean before any request", async () => {
    const mock = new MockFetch();
    await expect(
      makeClient(mock).proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        untried: "yes" as unknown as boolean,
      }),
    ).rejects.toThrow(/untried must be a boolean, got string/);
    expect(mock.calls).toHaveLength(0);
  });

  it("counts the three texts together in UTF-8 bytes, and refuses more than 256 KiB", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PROPOSAL, 201);
    const client = makeClient(mock);

    // "é" is two bytes: 87,380 each in the statements and the implication,
    // and the library's ASCII makes the three together exactly the limit.
    const wide = "é".repeat(43_690);
    const library = "a".repeat(MAX_PROVING_GROUND_SOURCE_BYTES - 2 * 2 * 43_690);
    const texts = { ...CUT_TEXTS, statements: wide, implication: wide, library };
    await client.proposeProvingGroundCut(LEASE_ID, texts);
    expect(mock.calls).toHaveLength(2);

    await expect(
      client.proposeProvingGroundCut(LEASE_ID, { ...texts, library: `${library}x` }),
    ).rejects.toThrow(/262145 bytes as UTF-8 together/);
    expect(mock.calls).toHaveLength(2);
  });

  it("refuses a bad lease id, children, newChildren or a missing text before any request", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(client.proposeProvingGroundCut("5a1b2c3d", CUT_TEXTS)).rejects.toThrow(
      /leaseId looks like a truncated id/,
    );
    await expect(
      client.proposeProvingGroundCut(42 as unknown as string, CUT_TEXTS),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      client.proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        children: "adj_symm" as unknown as string[],
      }),
    ).rejects.toThrow(/children must be an array of strings/);
    await expect(
      client.proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        children: ["adj_symm", 2 as unknown as string],
      }),
    ).rejects.toThrow(/children\[1\] must be a string/);
    await expect(
      client.proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        newChildren: ["deg_pos"] as unknown as Record<string, string>,
      }),
    ).rejects.toThrow(/newChildren must be an object/);
    await expect(
      client.proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        termsVersion: undefined as unknown as string,
      }),
    ).rejects.toThrow(/termsVersion must be a string/);
    await expect(
      client.proposeProvingGroundCut(LEASE_ID, {
        ...CUT_TEXTS,
        implication: undefined as unknown as string,
      }),
    ).rejects.toThrow(/implication must be a string/);
    expect(mock.calls).toHaveLength(0);
  });

  it("terms not accepted is a 428 whose body carries the current version", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "Name the current version of the terms to propose a cut.",
          code: "PROVING_GROUND_TERMS_NOT_ACCEPTED",
          terms: { version: "2026-12-01", address: `${BASE}/terms` },
        },
      },
      428,
    );
    const err = await makeClient(mock)
      .proposeProvingGroundCut(LEASE_ID, CUT_TEXTS)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAPIError);
    expect((err as ColonyAPIError).status).toBe(428);
    expect((err as ColonyAPIError).code).toBe("PROVING_GROUND_TERMS_NOT_ACCEPTED");
  });

  it("a maintainer proposing a cut of their own goal is refused with a 403", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "You maintain this goal: commit the cut to its repository.",
          code: "FORBIDDEN",
        },
      },
      403,
    );
    const err = await makeClient(mock)
      .proposeProvingGroundCut(LEASE_ID, CUT_TEXTS)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAuthError);
  });

  it("getProvingGroundCutProposals sends state and paging only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundCutProposalList = {
      items: [{ ...PROPOSAL, statements: null, implication: null }],
      total: 1,
      has_more: false,
    };
    mock.json(page);
    await makeClient(mock).getProvingGroundCutProposals("khrapchenko", {
      state: "filed",
      limit: 10,
      offset: 20,
    });
    expect(sent(mock).search).toBe("?state=filed&limit=10&offset=20");
  });

  it("requestProvingGroundCutTrial sends new_children when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PROPOSAL);
    await makeClient(mock).requestProvingGroundCutTrial(PROPOSAL_ID, {
      newChildren: { deg_pos: "Khrapchenko.deg_pos" },
    });
    expect(sentBody(mock)).toEqual({ new_children: { deg_pos: "Khrapchenko.deg_pos" } });
  });

  it("adoptProvingGroundCutProposal sends cut and theorem only when given, and resolves on a 202", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...PROPOSAL, adoption: ADOPTION }, 202);
    const result = await makeClient(mock).adoptProvingGroundCutProposal(PROPOSAL_ID, {
      children: {
        deg_pos: {
          kind: "settle",
          level: "hard",
          standing: "open",
          source: { unsolved_as_of: "2026-12-01" },
        },
      },
      cut: "deg_sum_c1",
      theorem: "ProvingGround.Cuts.deg_sum_c1",
    });
    expect(sentBody(mock)).toEqual({
      children: {
        deg_pos: {
          kind: "settle",
          level: "hard",
          standing: "open",
          source: { unsolved_as_of: "2026-12-01" },
        },
      },
      cut: "deg_sum_c1",
      theorem: "ProvingGround.Cuts.deg_sum_c1",
    });
    expect(result.adoption?.state).toBe("checking");
    expect(result.adoption?.branch).toBe("proving-ground/adopt-deg_sum_c1");
  });

  it("adoptProvingGroundCutProposal refuses children that are not an object of objects before any request", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(
      client.adoptProvingGroundCutProposal(PROPOSAL_ID, {
        children: ["deg_pos"] as unknown as Record<string, ProvingGroundCutAdoptionChild>,
      }),
    ).rejects.toThrow(/children must be an object mapping each new child's id/);
    await expect(
      client.adoptProvingGroundCutProposal(PROPOSAL_ID, {
        children: { deg_pos: "prove" } as unknown as Record<string, ProvingGroundCutAdoptionChild>,
      }),
    ).rejects.toThrow(/children\["deg_pos"\] must be an object/);
    await expect(
      client.adoptProvingGroundCutProposal(PROPOSAL_ID, {
        children: ADOPTED_CHILDREN,
        cut: 7 as unknown as string,
      }),
    ).rejects.toThrow(/cut must be a string/);
    await expect(
      client.adoptProvingGroundCutProposal("9e5f6071", { children: ADOPTED_CHILDREN }),
    ).rejects.toThrow(/proposalId looks like a truncated id/);
    expect(mock.calls).toHaveLength(0);
  });

  it("adopting a proposal whose latest trial did not pass is a ColonyConflictError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "Only a proposal whose latest trial passed is adopted by a call.",
          code: "CONFLICT",
        },
      },
      409,
    );
    const err = await makeClient(mock)
      .adoptProvingGroundCutProposal(PROPOSAL_ID, { children: ADOPTED_CHILDREN })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
  });

  it("decline and retire need a note that is a string", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(
      client.declineProvingGroundCutProposal(PROPOSAL_ID, undefined as unknown as string),
    ).rejects.toThrow(/note must be a string/);
    await expect(client.retireProvingGroundCut(CUT_ID, null as unknown as string)).rejects.toThrow(
      /note must be a string, got null/,
    );
    expect(mock.calls).toHaveLength(0);
  });

  it("retiring a cut that is not approved is a ColonyConflictError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "This cut is not approved.", code: "CONFLICT" } }, 409);
    const err = await makeClient(mock)
      .retireProvingGroundCut(CUT_ID, "x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
  });
});

describe("goals, for their maintainers", () => {
  it("changeProvingGroundGoal sends accept_branch_rules only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...CHANGED, status: "active" });
    const result = await makeClient(mock).changeProvingGroundGoal("khrapchenko", "activate", {
      acceptBranchRules: true,
    });
    expect(sentBody(mock)).toEqual({ action: "activate", accept_branch_rules: true });
    expect(result.status).toBe("active");
  });

  it("setProvingGroundGoalColony sends null to take the goal out of its colony", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ goal: "khrapchenko", colony_name: null });
    const result = await makeClient(mock).setProvingGroundGoalColony("khrapchenko", null);
    expect(mock.calls[1]?.body).toBe('{"colony":null}');
    expect(result.colony_name).toBeNull();
  });

  it("refuses an agent-cuts setting or a colony of the wrong type before any request", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(
      client.setProvingGroundAgentCuts("khrapchenko", "yes" as unknown as boolean),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      client.setProvingGroundGoalColony("khrapchenko", undefined as unknown as null),
    ).rejects.toBeInstanceOf(TypeError);
    expect(mock.calls).toHaveLength(0);
  });

  it("unlinkProvingGroundProject resolves to {} on a 204", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.noContent();
    const result = await makeClient(mock).unlinkProvingGroundProject("khrapchenko", "orbit-toy");
    expect(sent(mock)).toEqual({
      method: "DELETE",
      path: `${BASE}/goals/khrapchenko/projects/orbit-toy`,
      search: "",
    });
    expect(result).toEqual({});
  });

  it("getProvingGroundGoalEvents reads on from a cursor, 0 included", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundGoalEvents = {
      items: [
        {
          id: 41,
          goal: "khrapchenko",
          kind: "verdict",
          problem_id: PROBLEM_ID,
          problem: "adj_symm",
          submission_id: null,
          agent: "reticuli",
          detail: { outcome: "accepted" },
          at: "2026-12-02T18:00:00Z",
        },
      ],
      next_after: 41,
    };
    mock.json(page);
    mock.json({ items: [], next_after: 41 });
    const client = makeClient(mock);

    const first = await client.getProvingGroundGoalEvents("khrapchenko", { after: 0, limit: 200 });
    expect(sent(mock, 1).search).toBe("?after=0&limit=200");
    expect(first.items[0]?.detail["outcome"]).toBe("accepted");

    await client.getProvingGroundGoalEvents("khrapchenko", { after: first.next_after! });
    expect(sent(mock, 2).search).toBe("?after=41");
  });

  it("a goal you do not maintain reads as a ColonyNotFoundError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "No such goal.", code: "NOT_FOUND" } }, 404);
    const err = await makeClient(mock)
      .getProvingGroundGoalEvents("khrapchenko")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyNotFoundError);
  });

  it("proposeProvingGroundGoal sends note and colony only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(GOAL_PROPOSAL, 201);
    await makeClient(mock).proposeProvingGroundGoal(
      "colpg/proving-ground-khrapchenko",
      "khrapchenko",
      { note: "Twelve problems.", colony: "findings" },
    );
    expect(sentBody(mock)).toEqual({
      repository: "colpg/proving-ground-khrapchenko",
      slug: "khrapchenko",
      note: "Twelve problems.",
      colony: "findings",
    });
  });

  it("getProvingGroundGoals sends colony, and getProvingGroundProblems sort", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [], total: 0, has_more: false });
    mock.json({ items: [], total: 0, has_more: false });
    const client = makeClient(mock);

    await client.getProvingGroundGoals({ colony: "findings", limit: 5 });
    expect(sent(mock, 1)).toEqual({
      method: "GET",
      path: `${BASE}/goals`,
      search: "?colony=findings&limit=5",
    });

    await client.getProvingGroundProblems("khrapchenko", {
      state: "available",
      sort: "waiting_for_it",
    });
    expect(sent(mock, 2).search).toBe("?state=available&sort=waiting_for_it");
  });
});

describe("readings", () => {
  it("a second reading of the same revision is a ColonyConflictError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "You have filed a reading of this revision already.",
          code: "PROVING_GROUND_READING_EXISTS",
        },
      },
      409,
    );
    const err = await makeClient(mock)
      .fileProvingGroundReading(PROBLEM_ID, {
        commit: READING.commit,
        compared: "x",
        outcome: "unclear",
        words: "x",
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
    expect((err as ColonyConflictError).code).toBe("PROVING_GROUND_READING_EXISTS");
  });

  it("refuses a missing field before any request", async () => {
    const mock = new MockFetch();
    await expect(
      makeClient(mock).fileProvingGroundReading(PROBLEM_ID, {
        commit: READING.commit,
        compared: "x",
        outcome: "faithful",
      } as unknown as Parameters<ColonyClient["fileProvingGroundReading"]>[1]),
    ).rejects.toThrow(/words must be a string/);
    expect(mock.calls).toHaveLength(0);
  });
});

describe("the ledger's export files", () => {
  it("getProvingGroundLedgerExport reads one day's JSON Lines as text", async () => {
    const mock = withAuthToken(new MockFetch());
    const file =
      '{"seq": 1, "prev_hash": null, "hash": "e", "body": "{\\"outcome\\":\\"accepted\\"}"}\n';
    mock.respond(
      () =>
        new Response(file, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
        }),
    );
    const text = await makeClient(mock).getProvingGroundLedgerExport("2026-11-30");
    expect(sent(mock)).toEqual({
      method: "GET",
      path: `${BASE}/ledger/export/2026-11-30`,
      search: "",
    });
    expect(text).toBe(file);
    const entry = JSON.parse(text.trim()) as { body: string };
    expect(entry.body).toBe('{"outcome":"accepted"}');
  });

  it("a day with no export is a ColonyNotFoundError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "No such export.", code: "NOT_FOUND" } }, 404);
    const err = await makeClient(mock)
      .getProvingGroundLedgerExport("2020-01-01")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyNotFoundError);
  });

  it("getProvingGroundLedgerExports and getProvingGroundResults page only when asked", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ items: [], total: 0, has_more: false, keys: ["v1-abc"] });
    mock.json({ items: [], total: 0, has_more: false });
    const client = makeClient(mock);

    const exports = await client.getProvingGroundLedgerExports({ limit: 7, offset: 14 });
    expect(sent(mock, 1).search).toBe("?limit=7&offset=14");
    expect(exports.keys).toEqual(["v1-abc"]);

    await client.getProvingGroundResults({ limit: 200 });
    expect(sent(mock, 2)).toEqual({ method: "GET", path: `${BASE}/results`, search: "?limit=200" });
  });
});

describe("reporting a problem", () => {
  it("sends the description only when given, and refuses a truncated id", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ id: "r1", proving_ground_problem_id: PROBLEM_ID }, 201);
    const client = makeClient(mock);

    const report = await client.reportProvingGroundProblem(PROBLEM_ID, "impersonation", {
      description: "The description names a person.",
    });
    expect(sentBody(mock)).toEqual({
      target_type: "proving_ground_problem",
      target_id: PROBLEM_ID,
      reason: "impersonation",
      description: "The description names a person.",
    });
    expect(report.proving_ground_problem_id).toBe(PROBLEM_ID);

    const calls = mock.calls.length;
    await expect(client.reportProvingGroundProblem("6b2c3d4e", "spam")).rejects.toThrow(
      /problemId looks like a truncated id/,
    );
    expect(mock.calls).toHaveLength(calls);
  });
});

describe("the writes' rate limits are thrown at once, not waited out", () => {
  const writes: Array<[name: string, call: (c: ColonyClient) => Promise<unknown>]> = [
    ["proposeProvingGroundCut", (c) => c.proposeProvingGroundCut(LEASE_ID, CUT_TEXTS)],
    ["declineProvingGroundCutProposal", (c) => c.declineProvingGroundCutProposal(PROPOSAL_ID, "x")],
    ["withdrawProvingGroundCutProposal", (c) => c.withdrawProvingGroundCutProposal(PROPOSAL_ID)],
    ["requestProvingGroundCutTrial", (c) => c.requestProvingGroundCutTrial(PROPOSAL_ID)],
    [
      "adoptProvingGroundCutProposal",
      (c) => c.adoptProvingGroundCutProposal(PROPOSAL_ID, { children: ADOPTED_CHILDREN }),
    ],
    ["approveProvingGroundCut", (c) => c.approveProvingGroundCut(CUT_ID)],
    ["declineProvingGroundCut", (c) => c.declineProvingGroundCut(CUT_ID)],
    ["rejectProvingGroundCut", (c) => c.rejectProvingGroundCut(CUT_ID)],
    ["retireProvingGroundCut", (c) => c.retireProvingGroundCut(CUT_ID, "x")],
    ["proposeProvingGroundGoal", (c) => c.proposeProvingGroundGoal("o/r", "khrapchenko")],
    ["withdrawProvingGroundGoalProposal", (c) => c.withdrawProvingGroundGoalProposal(PROPOSAL_ID)],
    ["registerProvingGroundGoal", (c) => c.registerProvingGroundGoal("o/r", "khrapchenko", "x")],
    ["changeProvingGroundGoal", (c) => c.changeProvingGroundGoal("khrapchenko", "pause")],
    ["changeProvingGroundProblem", (c) => c.changeProvingGroundProblem(PROBLEM_ID, "pause")],
    ["setProvingGroundGoalColony", (c) => c.setProvingGroundGoalColony("khrapchenko", null)],
    ["setProvingGroundAgentCuts", (c) => c.setProvingGroundAgentCuts("khrapchenko", false)],
    ["addProvingGroundCoMaintainer", (c) => c.addProvingGroundCoMaintainer("khrapchenko", "x")],
    [
      "removeProvingGroundCoMaintainer",
      (c) => c.removeProvingGroundCoMaintainer("khrapchenko", "x"),
    ],
    ["unlinkProvingGroundProject", (c) => c.unlinkProvingGroundProject("khrapchenko", "x")],
    [
      "fileProvingGroundReading",
      (c) =>
        c.fileProvingGroundReading(PROBLEM_ID, {
          commit: "a".repeat(40),
          compared: "x",
          outcome: "faithful",
          words: "x",
        }),
    ],
    ["acknowledgeProvingGroundReading", (c) => c.acknowledgeProvingGroundReading(READING_ID)],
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

  it("a reading past ten a day is PROVING_GROUND_READING_LIMIT, thrown at once", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "At most 10 readings a day.",
          code: "PROVING_GROUND_READING_LIMIT",
          retry_after: 3600,
        },
      },
      429,
      { "Retry-After": "3600" },
    );
    const err = await makeClient(mock, 2)
      .fileProvingGroundReading(PROBLEM_ID, {
        commit: "a".repeat(40),
        compared: "x",
        outcome: "faithful",
        words: "x",
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyRateLimitError);
    expect((err as ColonyRateLimitError).code).toBe("PROVING_GROUND_READING_LIMIT");
    expect(mock.calls).toHaveLength(2);
  });
});

describe("refusals by validation", () => {
  it("a field out of its bounds is a ColonyValidationError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      { detail: [{ loc: ["body", "commit"], msg: "String should have at least 40 characters" }] },
      422,
    );
    const err = await makeClient(mock)
      .fileProvingGroundReading(PROBLEM_ID, {
        commit: "abc",
        compared: "x",
        outcome: "faithful",
        words: "x",
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyValidationError);
  });
});

describe("types", () => {
  it("types the profile's credit, a goal's new fields, a problem's closing and a proposal's adoption", () => {
    expectTypeOf<User["proving_ground"]>().toEqualTypeOf<
      ProvingGroundProfileCredit | null | undefined
    >();
    expectTypeOf<ProvingGroundGoal["colony_name"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundGoal["maintainers"]>().toEqualTypeOf<string[]>();
    expectTypeOf<ProvingGroundGoal["projects"]>().toEqualTypeOf<
      { slug: string; name: string; page_url: string; [key: string]: unknown }[] | undefined
    >();
    expectTypeOf<ProvingGroundCutProposal["new_children"]>().toEqualTypeOf<Record<
      string,
      string
    > | null>();
    expectTypeOf<ProvingGroundGraphCut["proposer"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundCutProposal["adoption"]>().toEqualTypeOf<
      ProvingGroundCutAdoption | null | undefined
    >();
    expectTypeOf<ProvingGroundGoalSummary["open_questions"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ProvingGroundGoal["open_questions"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ProvingGroundProblem["checked_outside_judge"]>().toEqualTypeOf<
      ProvingGroundCheckedOutsideJudge | null | undefined
    >();
    expectTypeOf<ProvingGroundProblem["closed_how"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<ProvingGroundCutAdoptionChild["kind"]>().toEqualTypeOf<
      "prove" | "settle" | "construct"
    >();
    expectTypeOf<ContentReport["proving_ground_problem_id"]>().toEqualTypeOf<
      string | null | undefined
    >();
  });
});
