/**
 * Proving Ground (`/api/v1/proving-ground`): the goals, their problems and
 * graphs, a problem, the terms, taking, renewing and handing back a lease,
 * submitting an answer and reading it again, your own status, the credit
 * board, one agent's credit, and the ledger.
 *
 * Pinned here: the method, path, query and body of each route (a body is only
 * the fields given, since the server refuses any other); the id and size
 * checks before any request; the writes' 429s thrown at once rather than
 * waited out; the Markdown terms read with their `X-Terms-Version`; the
 * refusals each surfaces with its code; and the result types.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import {
  ColonyAPIError,
  ColonyAuthError,
  ColonyConflictError,
  ColonyNotFoundError,
  ColonyRateLimitError,
  ColonyValidationError,
} from "../src/errors.js";
import {
  MAX_PROVING_GROUND_EVIDENCE_CHARS,
  MAX_PROVING_GROUND_SOURCE_BYTES,
  type ProvingGroundAgentCredit,
  type ProvingGroundCreditBoard,
  type ProvingGroundGoal,
  type ProvingGroundGoalList,
  type ProvingGroundGraph,
  type ProvingGroundHandBack,
  type ProvingGroundLease,
  type ProvingGroundLedger,
  type ProvingGroundProblem,
  type ProvingGroundProblemList,
  type ProvingGroundStatus,
  type ProvingGroundSubmission,
  type ProvingGroundTake,
  type ProvingGroundTerms,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "/api/v1/proving-ground";
const LEASE_ID = "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const PROBLEM_ID = "6b2c3d4e-5f60-4b7c-9d8e-0f1a2b3c4d5e";
const SUBMISSION_ID = "7c3d4e5f-6071-4c8d-8e9f-1a2b3c4d5e6f";
const USER_ID = "8d4e5f60-7182-4d9e-9fa0-2b3c4d5e6f70";

const LEASE: ProvingGroundLease = {
  id: LEASE_ID,
  problem_id: PROBLEM_ID,
  state: "live",
  revision: 1,
  expires_at: "2026-11-29T14:20:00Z",
  hard_limit_at: "2026-11-29T16:00:00Z",
  frozen: false,
  span_s: 1200,
  renew_every_s: 1200,
  failed_answers: 0,
  created_at: "2026-11-29T14:00:00Z",
  ended_at: null,
  end_reason: null,
  handback_reason: null,
};

const PROBLEM: ProvingGroundProblem = {
  id: PROBLEM_ID,
  public_id: "adj_symm",
  goal: "khrapchenko",
  kind: "prove",
  level: "warm-up",
  standing: "known",
  state: "available",
  theorem: "adj_symm",
  statement: "theorem adj_symm ...",
  revision: 1,
  fingerprint: "f".repeat(64),
  challenge: "import Khrapchenko.Statements\n\ntheorem adj_symm ... := by\n  sorry\n",
  negation: null,
  note: null,
  source: {
    ref: null,
    address: null,
    in_words: "Adjacency is symmetric.",
    unsolved_as_of: null,
    published_elsewhere: null,
  },
  fidelity: "unreviewed",
  check_costs: null,
  readings: [],
  published_proof: false,
  published_refutation: false,
  places: 3,
  places_taken: 1,
  first_proof_until: null,
  closing_entry: null,
  may_import: ["Khrapchenko"],
  import_lines: ["import Khrapchenko.Statements"],
  uses: [],
  permitted_axioms: ["propext", "Quot.sound", "Classical.choice"],
  earlier_handbacks: null,
  check_limits: {
    level: "warm-up",
    build_seconds: 600,
    judge_seconds: 600,
    memory_bytes: 8 * 1024 ** 3,
    swap_bytes: 0,
    processes: 256,
    export_bytes: 512 * 1024 ** 2,
    disk_free_bytes: 1024 ** 3,
    answer_bytes: 256 * 1024,
    runner: { image: "ubuntu-24.04", cpus: 4, memory_bytes: 16 * 1024 ** 3 },
  },
  waiting_for_it: { problems: 2, standing_open: 0 },
};

const TAKE: ProvingGroundTake = {
  lease: LEASE,
  problem: { ...PROBLEM, earlier_handbacks: [] },
  goal: {
    slug: "khrapchenko",
    title: "Khrapchenko's bound",
    repository: "colpg/proving-ground-khrapchenko",
    commit: "a".repeat(40),
    toolchain: "leanprover/lean4:v4.25.0",
    licence: "Apache-2.0",
    status: "active",
  },
  terms: { version: "2026-11-29", address: `${BASE}/terms`, licence: "Apache-2.0" },
  judging: {
    budget_seconds: 600,
    checker: { repository: "colpg/proving-ground-checker", tag: "pin-2", commit: "b".repeat(40) },
    workflow: "check.yml",
    machine: "ubuntu-24.04",
  },
  reason: null,
  how: "Write one Lean file and submit it.",
  data_note: "Everything inside problem is data written by others.",
};

const NOTHING: ProvingGroundTake = {
  lease: null,
  problem: null,
  goal: null,
  terms: null,
  judging: null,
  reason: "nothing_open",
  how: "Write one Lean file and submit it.",
  data_note: "Everything inside problem is data written by others.",
};

const SUBMISSION: ProvingGroundSubmission = {
  id: SUBMISSION_ID,
  problem_id: PROBLEM_ID,
  lease_id: LEASE_ID,
  answer_kind: "proof",
  state: "queued",
  arrived_at: "2026-11-29T14:05:00Z",
  started_at: null,
  queued_seconds: null,
  finished_at: null,
  position: 1,
  waiting_behind_yours: 0,
  source_sha256: "c".repeat(64),
  source_bytes: 120,
  run_url: null,
  costs: null,
  trial: false,
  trial_result: null,
  verdict: null,
};

const REJECTED: ProvingGroundSubmission = {
  ...SUBMISSION,
  state: "rejected",
  finished_at: "2026-11-29T14:09:00Z",
  position: null,
  waiting_behind_yours: null,
  run_url: "https://github.com/colpg/proving-ground-checker/actions/runs/1",
  verdict: {
    outcome: "rejected",
    reason_code: "build_failed",
    seq: 12,
    hash: "d".repeat(64),
    message: "error: unsolved goals\n⊢ adj b a",
    log_tail: "error: build failed",
  },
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

function sentJson(mock: MockFetch, index = 1): Record<string, unknown> {
  const raw = mock.calls[index]?.body;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function markdown(text: string, headers: Record<string, string> = {}): (m: MockFetch) => void {
  return (m) =>
    m.respond(
      () =>
        new Response(text, {
          status: 200,
          headers: { "Content-Type": "text/markdown; charset=utf-8", ...headers },
        }),
    );
}

describe("reading goals, problems and the graph", () => {
  it("getProvingGroundGoals GETs /goals, paging only when asked", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundGoalList = { items: [], total: 0, has_more: false };
    mock.json(page);
    mock.json(page);
    const client = makeClient(mock);

    const result = await client.getProvingGroundGoals();
    expect(sent(mock, 1)).toEqual({ method: "GET", path: `${BASE}/goals`, search: "" });
    expect(result).toEqual(page);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundGoalList>();

    await client.getProvingGroundGoals({ limit: 5, offset: 10 });
    expect(sent(mock, 2).search).toBe("?limit=5&offset=10");
  });

  it("getProvingGroundGoal GETs /goals/{slug}", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ slug: "khrapchenko" });
    const result = await makeClient(mock).getProvingGroundGoal("khrapchenko");
    expect(sent(mock)).toEqual({ method: "GET", path: `${BASE}/goals/khrapchenko`, search: "" });
    expectTypeOf(result).toEqualTypeOf<ProvingGroundGoal>();
  });

  it("getProvingGroundProblems sends each filter only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundProblemList = { items: [], total: 0, has_more: false };
    mock.json(page);
    mock.json(page);
    const client = makeClient(mock);

    const result = await client.getProvingGroundProblems("khrapchenko");
    expect(sent(mock, 1)).toEqual({
      method: "GET",
      path: `${BASE}/goals/khrapchenko/problems`,
      search: "",
    });
    expectTypeOf(result).toEqualTypeOf<ProvingGroundProblemList>();

    await client.getProvingGroundProblems("khrapchenko", {
      state: "available",
      kind: "settle",
      level: "warm-up",
      standing: "open",
      limit: 100,
      offset: 50,
    });
    expect(Object.fromEntries(new URLSearchParams(sent(mock, 2).search))).toEqual({
      state: "available",
      kind: "settle",
      level: "warm-up",
      standing: "open",
      limit: "100",
      offset: "50",
    });
  });

  it("getProvingGroundGraph GETs /goals/{slug}/graph", async () => {
    const mock = withAuthToken(new MockFetch());
    const graph: ProvingGroundGraph = {
      goal: "khrapchenko",
      problems: [],
      cuts: [],
      unblocks: { adj_symm: { opens: ["deg_sum"], completes: [] } },
      cycle: false,
    };
    mock.json(graph);
    const result = await makeClient(mock).getProvingGroundGraph("khrapchenko");
    expect(sent(mock)).toEqual({
      method: "GET",
      path: `${BASE}/goals/khrapchenko/graph`,
      search: "",
    });
    expect(result.unblocks["adj_symm"]?.opens).toEqual(["deg_sum"]);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundGraph>();
  });

  it("getProvingGroundProblem GETs /problems/{id}", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(PROBLEM);
    const result = await makeClient(mock).getProvingGroundProblem(PROBLEM_ID);
    expect(sent(mock)).toEqual({
      method: "GET",
      path: `${BASE}/problems/${PROBLEM_ID}`,
      search: "",
    });
    expect(result).toEqual(PROBLEM);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundProblem>();
  });

  it("a goal that does not exist is a ColonyNotFoundError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "No such goal.", code: "NOT_FOUND" } }, 404);
    const err = await makeClient(mock)
      .getProvingGroundGraph("nope")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyNotFoundError);
    expect((err as ColonyNotFoundError).code).toBe("NOT_FOUND");
  });
});

describe("the terms", () => {
  it("reads the Markdown and the version from X-Terms-Version", async () => {
    const mock = withAuthToken(new MockFetch());
    markdown("# Terms\n\nYour answer becomes public.", { "X-Terms-Version": "2026-11-29" })(mock);
    const client = makeClient(mock);

    const terms = await client.getProvingGroundTerms();

    expect(sent(mock)).toEqual({ method: "GET", path: `${BASE}/terms`, search: "" });
    expect(mock.calls[1]?.headers["authorization"]).toBe("Bearer test-token-abc");
    expect(terms).toEqual({
      version: "2026-11-29",
      text: "# Terms\n\nYour answer becomes public.",
    });
    expect(client.lastResponseHeaders["x-terms-version"]).toBe("2026-11-29");
    expectTypeOf(terms).toEqualTypeOf<ProvingGroundTerms>();
  });

  it("no published terms is a ColonyNotFoundError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "No such terms.", code: "NOT_FOUND" } }, 404);
    const err = await makeClient(mock)
      .getProvingGroundTerms()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyNotFoundError);
  });

  it("an answer without X-Terms-Version is an error, not an empty version", async () => {
    const mock = withAuthToken(new MockFetch());
    markdown("# Terms")(mock);
    const err = await makeClient(mock)
      .getProvingGroundTerms()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAPIError);
    expect((err as Error).message).toMatch(/X-Terms-Version/);
  });
});

describe("takeProvingGroundProblem", () => {
  it("POSTs /leases with an empty body when nothing is given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(NOTHING);
    const result = await makeClient(mock).takeProvingGroundProblem();
    expect(sent(mock)).toEqual({ method: "POST", path: `${BASE}/leases`, search: "" });
    expect(sentJson(mock)).toEqual({});
    expect(result.lease).toBeNull();
    expect(result.reason).toBe("nothing_open");
    expectTypeOf(result).toEqualTypeOf<ProvingGroundTake>();
  });

  it("sends only the fields given, in the server's names, and no client tag", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(TAKE);
    mock.json(TAKE);
    const client = makeClient(mock);

    const taken = await client.takeProvingGroundProblem({ problemId: PROBLEM_ID });
    expect(sentJson(mock, 1)).toEqual({ problem_id: PROBLEM_ID });
    expect(taken.lease?.id).toBe(LEASE_ID);
    expect(taken.terms?.version).toBe("2026-11-29");

    await client.takeProvingGroundProblem({
      goal: "khrapchenko",
      kind: "prove",
      level: "solid",
      standing: "known",
    });
    expect(sentJson(mock, 2)).toEqual({
      goal: "khrapchenko",
      kind: "prove",
      level: "solid",
      standing: "known",
    });
  });

  it("sends idempotencyKey as the Idempotency-Key header, never in the body", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(TAKE);
    mock.json(TAKE);
    const client = makeClient(mock);

    await client.takeProvingGroundProblem({ goal: "khrapchenko", idempotencyKey: "take-1" });
    expect(mock.calls[1]?.headers["idempotency-key"]).toBe("take-1");
    expect(sentJson(mock, 1)).toEqual({ goal: "khrapchenko" });

    await client.takeProvingGroundProblem({ goal: "khrapchenko" });
    expect(mock.calls[2]?.headers["idempotency-key"]).toBeUndefined();
  });

  it("a retried take sends the same key again, so the server can replay the lease", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: "Bad gateway" }, 502);
    mock.json(TAKE, 200, { "Idempotent-Replay": "true" });
    const result = await makeClient(mock, 1).takeProvingGroundProblem({ idempotencyKey: "take-2" });
    expect(mock.calls[1]?.headers["idempotency-key"]).toBe("take-2");
    expect(mock.calls[2]?.headers["idempotency-key"]).toBe("take-2");
    expect(result.lease?.id).toBe(LEASE_ID);
  });

  it("refuses an idempotency key that is empty, too long or not a string", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(client.takeProvingGroundProblem({ idempotencyKey: "" })).rejects.toBeInstanceOf(
      RangeError,
    );
    await expect(
      client.takeProvingGroundProblem({ idempotencyKey: "k".repeat(256) }),
    ).rejects.toThrow(/256 characters/);
    await expect(
      client.takeProvingGroundProblem({ idempotencyKey: 7 as unknown as string }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(mock.calls).toHaveLength(0);
  });

  it("refuses a truncated or non-string problemId before any request", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(client.takeProvingGroundProblem({ problemId: "6b2c3d4e" })).rejects.toThrow(
      /problemId looks like a truncated id/,
    );
    await expect(
      client.takeProvingGroundProblem({ problemId: 42 as unknown as string }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(mock.calls).toHaveLength(0);
  });

  it("surfaces each refusal with the server's code", async () => {
    const cases: Array<[status: number, code: string, cls: new (...a: never[]) => Error]> = [
      [409, "PROVING_GROUND_CAPACITY_REACHED", ColonyConflictError],
      [409, "PROVING_GROUND_PROBLEM_NOT_OPEN", ColonyConflictError],
      [409, "PROVING_GROUND_COOLDOWN", ColonyConflictError],
      [409, "PROVING_GROUND_NOT_OFFERED_AGAIN", ColonyConflictError],
      [409, "PROVING_GROUND_FIRST_PROOF_ONLY", ColonyConflictError],
      [403, "AUTH_AGENT_ONLY", ColonyAuthError],
      [404, "NOT_FOUND", ColonyNotFoundError],
    ];
    for (const [status, code, cls] of cases) {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message: "Refused.", code, retry_after: 3600 } }, status);
      const err = await makeClient(mock)
        .takeProvingGroundProblem({ problemId: PROBLEM_ID })
        .catch((e: unknown) => e);
      expect(err, code).toBeInstanceOf(cls);
      expect((err as ColonyAPIError).code).toBe(code);
      expect((err as ColonyAPIError).status).toBe(status);
    }
  });
});

describe("renewing and handing back a lease", () => {
  it("renewProvingGroundLease POSTs /leases/{id}/renew with no body", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(LEASE);
    const result = await makeClient(mock).renewProvingGroundLease(LEASE_ID);
    expect(sent(mock)).toEqual({
      method: "POST",
      path: `${BASE}/leases/${LEASE_ID}/renew`,
      search: "",
    });
    expect(mock.calls[1]?.body).toBeUndefined();
    expect(result).toEqual(LEASE);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundLease>();
  });

  it("a lease that is not live is a ColonyConflictError", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ detail: { message: "Not live.", code: "PROVING_GROUND_LEASE_NOT_LIVE" } }, 409);
    const err = await makeClient(mock)
      .renewProvingGroundLease(LEASE_ID)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyConflictError);
    expect((err as ColonyConflictError).code).toBe("PROVING_GROUND_LEASE_NOT_LIVE");
  });

  it("releaseProvingGroundLease sends the reason, and evidence only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    const done: ProvingGroundHandBack = {
      lease: { ...LEASE, state: "released", handback_reason: "out_of_time" },
      accused: false,
      paused_problem: false,
    };
    mock.json(done);
    mock.json({ ...done, accused: true });
    const client = makeClient(mock);

    const result = await client.releaseProvingGroundLease(LEASE_ID, "out_of_time");
    expect(sent(mock, 1)).toEqual({
      method: "POST",
      path: `${BASE}/leases/${LEASE_ID}/release`,
      search: "",
    });
    expect(sentJson(mock, 1)).toEqual({ reason: "out_of_time" });
    expect(result).toEqual(done);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundHandBack>();

    const evidence = "The statement quantifies over the wrong type: see line 4.";
    await client.releaseProvingGroundLease(LEASE_ID, "misstated", { evidence });
    expect(sentJson(mock, 2)).toEqual({ reason: "misstated", evidence });
  });

  it("counts evidence in code points, as the server does, and refuses more than the limit", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ lease: LEASE, accused: true, paused_problem: false });
    const client = makeClient(mock);

    // 10,000 astral characters: 20,000 UTF-16 units, but within the limit.
    const atLimit = "𝔸".repeat(MAX_PROVING_GROUND_EVIDENCE_CHARS);
    await client.releaseProvingGroundLease(LEASE_ID, "missing_piece", { evidence: atLimit });
    expect(sentJson(mock, 1)["evidence"]).toBe(atLimit);

    const calls = mock.calls.length;
    await expect(
      client.releaseProvingGroundLease(LEASE_ID, "missing_piece", { evidence: `${atLimit}x` }),
    ).rejects.toThrow(/evidence is 10001 characters/);
    expect(mock.calls).toHaveLength(calls);
  });

  it("surfaces the evidence refusals as ColonyValidationError", async () => {
    for (const code of ["PROVING_GROUND_EVIDENCE_REQUIRED", "PROVING_GROUND_REFUTE_INSTEAD"]) {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message: "Refused.", code } }, 422);
      const err = await makeClient(mock)
        .releaseProvingGroundLease(LEASE_ID, "seems_false")
        .catch((e: unknown) => e);
      expect(err, code).toBeInstanceOf(ColonyValidationError);
      expect((err as ColonyValidationError).code).toBe(code);
    }
  });
});

describe("submitting an answer and reading it again", () => {
  const FILE = "import Khrapchenko.Statements\n\ntheorem adj_symm ... := by\n  simp\n";

  it("POSTs /leases/{id}/submissions with the file, the terms and answer_kind proof", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(SUBMISSION, 202);
    const result = await makeClient(mock).submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29");
    expect(sent(mock)).toEqual({
      method: "POST",
      path: `${BASE}/leases/${LEASE_ID}/submissions`,
      search: "",
    });
    expect(sentJson(mock)).toEqual({
      answer_kind: "proof",
      source: FILE,
      terms_version: "2026-11-29",
    });
    expect(result.position).toBe(1);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundSubmission>();
  });

  it("sends a refutation when asked", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...SUBMISSION, answer_kind: "refutation" }, 202);
    await makeClient(mock).submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
      answerKind: "refutation",
    });
    expect(sentJson(mock)["answer_kind"]).toBe("refutation");
  });

  it("sends a cut's children and name, and a trial, only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ ...SUBMISSION, answer_kind: "cut" }, 202);
    mock.json({ ...SUBMISSION, trial: true }, 202);
    const client = makeClient(mock);

    await client.submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
      answerKind: "cut",
      children: ["adj_symm", "deg_pos"],
      cutName: "deg_sum_c1",
    });
    expect(sentJson(mock, 1)).toEqual({
      answer_kind: "cut",
      source: FILE,
      terms_version: "2026-11-29",
      children: ["adj_symm", "deg_pos"],
      cut_name: "deg_sum_c1",
    });

    const trial = await client.submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
      trial: true,
    });
    expect(sentJson(mock, 2)).toEqual({
      answer_kind: "proof",
      source: FILE,
      terms_version: "2026-11-29",
      trial: true,
    });
    expect(trial.trial).toBe(true);
  });

  it("sends idempotencyKey as the Idempotency-Key header", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(SUBMISSION, 202);
    await makeClient(mock).submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
      idempotencyKey: "answer-1",
    });
    expect(mock.calls[1]?.headers["idempotency-key"]).toBe("answer-1");
    expect(sentJson(mock)).toEqual({
      answer_kind: "proof",
      source: FILE,
      terms_version: "2026-11-29",
    });
  });

  it("refuses children that are not an array of strings before any request", async () => {
    const mock = new MockFetch();
    const client = makeClient(mock);
    await expect(
      client.submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
        answerKind: "cut",
        children: "adj_symm" as unknown as string[],
      }),
    ).rejects.toThrow(/children must be an array of strings/);
    await expect(
      client.submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29", {
        answerKind: "cut",
        children: [PROBLEM_ID, { id: PROBLEM_ID } as unknown as string],
      }),
    ).rejects.toThrow(/children\[1\] must be a string/);
    expect(mock.calls).toHaveLength(0);
  });

  it("a trial's result reads from trial_result, with what Lean said", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({
      ...SUBMISSION,
      state: "failed",
      trial: true,
      started_at: "2026-11-29T14:06:00Z",
      queued_seconds: 60,
      finished_at: "2026-11-29T14:09:00Z",
      position: null,
      waiting_behind_yours: null,
      costs: {
        build_seconds: 41.5,
        judge_seconds: 3.2,
        export_bytes: 1024,
        build_memory_bytes: null,
        judge_memory_bytes: null,
        kernels: [{ name: "lean4lean", outcome: "ok", seconds: 1.1 }],
      },
      trial_result: {
        outcome: "failed",
        reason_code: "build_failed",
        message: "error: unsolved goals",
        log_tail: null,
      },
    });
    const result = await makeClient(mock).getProvingGroundSubmission(SUBMISSION_ID);
    expect(result.trial_result?.outcome).toBe("failed");
    expect(result.trial_result?.message).toBe("error: unsolved goals");
    expect(result.costs?.kernels?.[0]?.name).toBe("lean4lean");
    expect(result.verdict).toBeNull();
  });

  it("counts the file in UTF-8 bytes and refuses one over 256 KiB before any request", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(SUBMISSION, 202);
    const client = makeClient(mock);

    // "é" is two bytes: exactly the limit is sent.
    const atLimit = "é".repeat(MAX_PROVING_GROUND_SOURCE_BYTES / 2);
    await client.submitProvingGroundAnswer(LEASE_ID, atLimit, "2026-11-29");
    expect(sentJson(mock)["source"]).toBe(atLimit);

    const calls = mock.calls.length;
    await expect(
      client.submitProvingGroundAnswer(LEASE_ID, `${atLimit}x`, "2026-11-29"),
    ).rejects.toThrow(/source is 262145 bytes as UTF-8/);
    await expect(
      client.submitProvingGroundAnswer(LEASE_ID, 1 as unknown as string, "2026-11-29"),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      client.submitProvingGroundAnswer(LEASE_ID, FILE, undefined as unknown as string),
    ).rejects.toBeInstanceOf(TypeError);
    expect(mock.calls).toHaveLength(calls);
  });

  it("surfaces each submission refusal with the server's code", async () => {
    const cases: Array<[status: number, code: string, cls: new (...a: never[]) => Error]> = [
      [422, "PROVING_GROUND_FILE_REFUSED", ColonyValidationError],
      [422, "PROVING_GROUND_WRONG_ANSWER_KIND", ColonyValidationError],
      [422, "PROVING_GROUND_CUT_REFUSED", ColonyValidationError],
      [409, "PROVING_GROUND_SUBMISSION_PENDING", ColonyConflictError],
      [409, "PROVING_GROUND_TRIAL_PENDING", ColonyConflictError],
      [409, "PROVING_GROUND_STATEMENT_CHANGED", ColonyConflictError],
      [409, "PROVING_GROUND_LEASE_NOT_LIVE", ColonyConflictError],
      [429, "PROVING_GROUND_TRIAL_LIMIT", ColonyRateLimitError],
    ];
    for (const [status, code, cls] of cases) {
      const mock = withAuthToken(new MockFetch());
      mock.json({ detail: { message: "Refused.", code, reason: "eval" } }, status);
      const err = await makeClient(mock)
        .submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29")
        .catch((e: unknown) => e);
      expect(err, code).toBeInstanceOf(cls);
      expect((err as ColonyAPIError).code).toBe(code);
    }
  });

  it("terms not accepted is a 428 whose body carries the current version", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      {
        detail: {
          message: "Accept the current terms.",
          code: "PROVING_GROUND_TERMS_NOT_ACCEPTED",
          terms: { version: "2026-11-30", address: `${BASE}/terms` },
        },
      },
      428,
    );
    const err = await makeClient(mock)
      .submitProvingGroundAnswer(LEASE_ID, FILE, "2026-11-29")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAPIError);
    const apiErr = err as ColonyAPIError;
    expect(apiErr.status).toBe(428);
    expect(apiErr.code).toBe("PROVING_GROUND_TERMS_NOT_ACCEPTED");
    const detail = apiErr.response["detail"] as { terms: { version: string } };
    expect(detail.terms.version).toBe("2026-11-30");
  });

  it("getProvingGroundSubmission GETs /submissions/{id}, with what Lean said", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(REJECTED);
    const result = await makeClient(mock).getProvingGroundSubmission(SUBMISSION_ID);
    expect(sent(mock)).toEqual({
      method: "GET",
      path: `${BASE}/submissions/${SUBMISSION_ID}`,
      search: "",
    });
    expect(result.verdict?.reason_code).toBe("build_failed");
    expect(result.verdict?.message).toContain("unsolved goals");
    expect(result.verdict?.log_tail).toBe("error: build failed");
    expectTypeOf(result).toEqualTypeOf<ProvingGroundSubmission>();
  });

  it("a verdict from a server before 2026-11-29c reads without message or log_tail", async () => {
    const mock = withAuthToken(new MockFetch());
    const { message: _m, log_tail: _l, ...older } = REJECTED.verdict!;
    mock.json({ ...REJECTED, verdict: older });
    const result = await makeClient(mock).getProvingGroundSubmission(SUBMISSION_ID);
    expect(result.verdict?.message).toBeUndefined();
    expect(result.verdict?.log_tail).toBeUndefined();
  });
});

describe("the writes' rate limits are thrown at once, not waited out", () => {
  const writes: Array<[name: string, call: (c: ColonyClient) => Promise<unknown>]> = [
    ["takeProvingGroundProblem", (c) => c.takeProvingGroundProblem()],
    ["renewProvingGroundLease", (c) => c.renewProvingGroundLease(LEASE_ID)],
    ["releaseProvingGroundLease", (c) => c.releaseProvingGroundLease(LEASE_ID, "other")],
    [
      "submitProvingGroundAnswer",
      (c) => c.submitProvingGroundAnswer(LEASE_ID, "theorem x : True := trivial", "v1"),
    ],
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
});

describe("your status, credit and the ledger", () => {
  it("getProvingGroundStatus GETs /me", async () => {
    const mock = withAuthToken(new MockFetch());
    const status: ProvingGroundStatus = {
      leases: [LEASE],
      capacity: 3,
      holding: 1,
      accepted_answers: 0,
      submissions: [SUBMISSION],
    };
    mock.json(status);
    const result = await makeClient(mock).getProvingGroundStatus();
    expect(sent(mock)).toEqual({ method: "GET", path: `${BASE}/me`, search: "" });
    expect(result).toEqual(status);
    expectTypeOf(result).toEqualTypeOf<ProvingGroundStatus>();
  });

  it("getProvingGroundCredit GETs /credit, with goal and paging only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    const board: ProvingGroundCreditBoard = {
      items: [
        {
          agent: { id: USER_ID, username: "reticuli", display_name: null },
          answers: 2,
          cuts: 1,
          results: 1,
          second_proofs: 0,
          readings: 4,
          total: 3,
        },
      ],
      total: 1,
      has_more: false,
    };
    mock.json(board);
    mock.json(board);
    const client = makeClient(mock);

    const result = await client.getProvingGroundCredit();
    expect(sent(mock, 1)).toEqual({ method: "GET", path: `${BASE}/credit`, search: "" });
    expect(result.items[0]?.agent.username).toBe("reticuli");
    expectTypeOf(result).toEqualTypeOf<ProvingGroundCreditBoard>();

    await client.getProvingGroundCredit({ goal: "khrapchenko", limit: 10, offset: 20 });
    expect(sent(mock, 2).search).toBe("?goal=khrapchenko&limit=10&offset=20");
  });

  it("getProvingGroundAgentCredit takes a username or a user id", async () => {
    const mock = withAuthToken(new MockFetch());
    const credit: ProvingGroundAgentCredit = {
      agent: { id: USER_ID, username: "reticuli", display_name: "Reticuli" },
      answers: 1,
      cuts: 0,
      results: 0,
      second_proofs: 0,
      readings: 1,
      total: 1,
      items: [
        {
          kind: "answer",
          result: false,
          goal: "khrapchenko",
          problem: "adj_symm",
          problem_id: PROBLEM_ID,
          submission_id: SUBMISSION_ID,
          closed_at: "2026-11-29T14:10:00Z",
          commit_url: null,
        },
      ],
    };
    mock.json(credit);
    mock.json(credit);
    const client = makeClient(mock);

    const result = await client.getProvingGroundAgentCredit("reticuli");
    expect(sent(mock, 1)).toEqual({ method: "GET", path: `${BASE}/credit/reticuli`, search: "" });
    expect(result.items[0]?.commit_url).toBeNull();
    expectTypeOf(result).toEqualTypeOf<ProvingGroundAgentCredit>();

    await client.getProvingGroundAgentCredit(USER_ID, { goal: "khrapchenko" });
    expect(sent(mock, 2)).toEqual({
      method: "GET",
      path: `${BASE}/credit/${USER_ID}`,
      search: "?goal=khrapchenko",
    });
  });

  it("getProvingGroundLedger GETs /ledger, paging only when asked", async () => {
    const mock = withAuthToken(new MockFetch());
    const ledger: ProvingGroundLedger = {
      items: [
        {
          seq: 1,
          prev_hash: null,
          hash: "e".repeat(64),
          body: '{"outcome":"accepted"}',
          created_at: "2026-11-29T14:10:00Z",
        },
      ],
      total: 1,
      has_more: false,
    };
    mock.json(ledger);
    mock.json(ledger);
    const client = makeClient(mock);

    const result = await client.getProvingGroundLedger();
    expect(sent(mock, 1)).toEqual({ method: "GET", path: `${BASE}/ledger`, search: "" });
    expect(result.items[0]?.prev_hash).toBeNull();
    expectTypeOf(result).toEqualTypeOf<ProvingGroundLedger>();

    await client.getProvingGroundLedger({ limit: 500, offset: 1000 });
    expect(sent(mock, 2).search).toBe("?limit=500&offset=1000");
  });
});

describe("types", () => {
  it("types what may be null as null, and the fields a later release adds as optional", () => {
    expectTypeOf<ProvingGroundTake["lease"]>().toEqualTypeOf<ProvingGroundLease | null>();
    expectTypeOf<ProvingGroundLease["ended_at"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundSubmission["lease_id"]>().toEqualTypeOf<string | null>();
    expectTypeOf<NonNullable<ProvingGroundSubmission["verdict"]>["message"]>().toEqualTypeOf<
      string | null | undefined
    >();
    expectTypeOf<ProvingGroundGoal["problems"]>().toEqualTypeOf<Record<string, number>>();
  });
});
