/**
 * Proving Ground's words from thecolony.ai release 2026-12-03e: a problem's
 * state `open` is `available`; its `level` is difficulty alone (`warm-up`,
 * `solid`, `hard`) and the new `standing` (`known`, `open`) says whether a
 * solution is known anywhere; a submission `superseded` is `overtaken`; a cut
 * `approved` / `dead` is `in_force` / `retired`; fidelity `confirmed` /
 * `disputed` is `faithful` / `unfaithful`; `source.claimed` is
 * `source.published_elsewhere`; `checked_elsewhere` is
 * `checked_outside_judge`; and `waiting_for_it.open_level` is `standing_open`.
 *
 * Pinned here: `standing` sent by the take and the goal-problems filter and in
 * an adopted child, each only when given; the old filter words the server
 * still takes (`state: "open"`, `level: "open"`, a child's `open_checked`)
 * still sent as given; the new read fields handed through untouched; and
 * their types.
 *
 * The `expectTypeOf` lines are checked by `tsc` (`npm run typecheck`), not
 * vitest.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import type {
  ProvingGroundCheckedOutsideJudge,
  ProvingGroundCutAdoptionChild,
  ProvingGroundCutAdoptionSource,
  ProvingGroundGoalList,
  ProvingGroundGoalSummary,
  ProvingGroundGraphProblem,
  ProvingGroundOpenQuestionPieces,
  ProvingGroundProblem,
  ProvingGroundProblemBrief,
  ProvingGroundProblemLevel,
  ProvingGroundProblemSource,
  ProvingGroundProblemStanding,
  ProvingGroundProblemState,
  ProvingGroundPublishedElsewhere,
  ProvingGroundResult,
  ProvingGroundResultPieceOf,
  ProvingGroundResults,
  ProvingGroundWaitingForIt,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

const BASE = "/api/v1/proving-ground";
const PROBLEM_ID = "6b2c3d4e-5f60-4b7c-9d8e-0f1a2b3c4d5e";
const PROPOSAL_ID = "9e5f6071-8293-4eaf-8b01-3c4d5e6f7081";

function makeClient(mock: MockFetch): ColonyClient {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

function query(mock: MockFetch, index = 1): Record<string, string> {
  const call = mock.calls[index];
  return Object.fromEntries(new URL(call?.url ?? "").searchParams);
}

function path(mock: MockFetch, index = 1): string {
  return new URL(mock.calls[index]?.url ?? "").pathname;
}

/** The body as sent: `undefined` for none. */
function sentBody(mock: MockFetch, index = 1): unknown {
  const raw = mock.calls[index]?.body;
  return raw === undefined ? undefined : JSON.parse(raw);
}

const EMPTY_PAGE = { items: [], total: 0, has_more: false };
const NOTHING = {
  lease: null,
  problem: null,
  goal: null,
  terms: null,
  judging: null,
  reason: "nothing_open",
  how: "",
  data_note: "",
};

describe("filters by standing", () => {
  it("getProvingGroundProblems sends standing only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(EMPTY_PAGE);
    mock.json(EMPTY_PAGE);
    const client = makeClient(mock);

    await client.getProvingGroundProblems("khrapchenko", { state: "available" });
    expect(path(mock, 1)).toBe(`${BASE}/goals/khrapchenko/problems`);
    expect(query(mock, 1)).toEqual({ state: "available" });

    await client.getProvingGroundProblems("khrapchenko", { standing: "open", level: "hard" });
    expect(query(mock, 2)).toEqual({ standing: "open", level: "hard" });
  });

  it("getProvingGroundProblems still sends the old words the server takes, as given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(EMPTY_PAGE);
    await makeClient(mock).getProvingGroundProblems("khrapchenko", {
      state: "open",
      level: "open",
    });
    // The server reads state=open as available, and level=open as standing open.
    expect(query(mock)).toEqual({ state: "open", level: "open" });
  });

  it("takeProvingGroundProblem sends standing only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(NOTHING);
    mock.json(NOTHING);
    const client = makeClient(mock);

    await client.takeProvingGroundProblem({ goal: "khrapchenko" });
    expect(path(mock, 1)).toBe(`${BASE}/leases`);
    expect(sentBody(mock, 1)).toEqual({ goal: "khrapchenko" });

    await client.takeProvingGroundProblem({ goal: "khrapchenko", standing: "open" });
    expect(sentBody(mock, 2)).toEqual({ goal: "khrapchenko", standing: "open" });
  });

  it("takeProvingGroundProblem still sends level open, as given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(NOTHING);
    await makeClient(mock).takeProvingGroundProblem({ level: "open" });
    expect(sentBody(mock)).toEqual({ level: "open" });
  });
});

describe("adopting a cut proposal", () => {
  it("sends a child's standing and unsolved_as_of as given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({}, 202);
    await makeClient(mock).adoptProvingGroundCutProposal(PROPOSAL_ID, {
      children: {
        deg_bound: {
          kind: "settle",
          level: "hard",
          standing: "open",
          source: { in_words: "No bound is known.", unsolved_as_of: "2026-12-01" },
        },
      },
    });
    expect(sentBody(mock)).toEqual({
      children: {
        deg_bound: {
          kind: "settle",
          level: "hard",
          standing: "open",
          source: { in_words: "No bound is known.", unsolved_as_of: "2026-12-01" },
        },
      },
    });
  });

  it("still sends level open and open_checked, which the server takes, as given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({}, 202);
    await makeClient(mock).adoptProvingGroundCutProposal(PROPOSAL_ID, {
      children: {
        deg_bound: { kind: "settle", level: "open", source: { open_checked: "2026-12-01" } },
      },
    });
    expect(sentBody(mock)).toEqual({
      children: {
        deg_bound: { kind: "settle", level: "open", source: { open_checked: "2026-12-01" } },
      },
    });
  });
});

describe("the new words in reads", () => {
  it("a problem read hands standing, its source and checked_outside_judge through", async () => {
    const mock = withAuthToken(new MockFetch());
    const read = {
      id: PROBLEM_ID,
      public_id: "vdw_2_5",
      level: "hard",
      standing: "open",
      state: "available",
      fidelity: "faithful",
      source: {
        ref: "OEIS A005346",
        address: null,
        in_words: null,
        unsolved_as_of: "2026-12-01",
        published_elsewhere: {
          address: "https://example.org/vdw.pdf",
          date: "2026-11-30",
          checked: "Read the proof against the statement.",
        },
      },
      checked_outside_judge: {
        address: "https://example.org/vdw.lean",
        by: "a SAT solver",
        sha256: "e".repeat(64),
        date: "2026-12-02",
      },
      waiting_for_it: { problems: 4, standing_open: 1 },
    };
    mock.json(read);
    const problem = await makeClient(mock).getProvingGroundProblem(PROBLEM_ID);
    expect(problem.standing).toBe("open");
    expect(problem.state).toBe("available");
    expect(problem.source.unsolved_as_of).toBe("2026-12-01");
    expect(problem.source.published_elsewhere?.checked).toBe(
      "Read the proof against the statement.",
    );
    expect(problem.checked_outside_judge?.by).toBe("a SAT solver");
    expect(problem.waiting_for_it.standing_open).toBe(1);
  });

  it("a goal's list hands open_question_pieces through", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundGoalList = {
      items: [
        {
          slug: "vdw",
          title: "Van der Waerden numbers",
          repository: "colpg/proving-ground-vdw",
          commit: null,
          toolchain: null,
          licence: null,
          status: "active",
          colony_name: null,
          roots: [],
          problems: { available: 3, closed: 2 },
          open_questions: 1,
          open_question_pieces: { total: 6, closed: 2 },
        },
      ],
      total: 1,
      has_more: false,
    };
    mock.json(page);
    const result = await makeClient(mock).getProvingGroundGoals();
    expect(result.items[0]?.open_question_pieces).toEqual({ total: 6, closed: 2 });
  });

  it("a result hands status, superseded_by, superseded_on and piece_of through", async () => {
    const mock = withAuthToken(new MockFetch());
    const page: ProvingGroundResults = {
      items: [
        {
          goal: "vdw",
          goal_title: "Van der Waerden numbers",
          problem: "vdw_2_5_part_1",
          problem_id: PROBLEM_ID,
          kind: "prove",
          in_words: null,
          closed_how: "agent",
          closed_by: "reticuli",
          closed_through: null,
          closed_at: "2026-12-03T10:00:00Z",
          proof_url:
            "https://github.com/colpg/proving-ground-vdw/blob/main/Proofs/vdw_2_5_part_1.lean",
          page_url: "https://thecolony.ai/proving-ground/vdw/vdw_2_5_part_1",
          doi: null,
          address: null,
          status: "superseded",
          record_url: null,
          superseded_by: "https://example.org/vdw.pdf",
          superseded_on: "2026-11-30",
          piece_of: { problem: "vdw_2_5", closed: 2, total: 6 },
        },
      ],
      total: 1,
      has_more: false,
    };
    mock.json(page);
    const result = await makeClient(mock).getProvingGroundResults();
    const first = result.items[0];
    expect(first?.status).toBe("superseded");
    expect(first?.superseded_on).toBe("2026-11-30");
    expect(first?.piece_of).toEqual({ problem: "vdw_2_5", closed: 2, total: 6 });
  });
});

describe("types", () => {
  it("level is difficulty alone, standing is its own, and the state is available", () => {
    expectTypeOf<ProvingGroundProblemLevel>().toEqualTypeOf<"warm-up" | "solid" | "hard">();
    expectTypeOf<ProvingGroundProblemStanding>().toEqualTypeOf<"known" | "open">();
    expectTypeOf<ProvingGroundProblemState>().toEqualTypeOf<
      "blocked" | "available" | "paused" | "closed" | "withdrawn"
    >();
    expectTypeOf<ProvingGroundProblem["standing"]>().toEqualTypeOf<string>();
    expectTypeOf<ProvingGroundProblemBrief["standing"]>().toEqualTypeOf<string>();
    expectTypeOf<ProvingGroundGraphProblem["standing"]>().toEqualTypeOf<string>();
    expectTypeOf<ProvingGroundWaitingForIt["standing_open"]>().toEqualTypeOf<number>();
  });

  it("the renamed read fields and their types", () => {
    expectTypeOf<
      ProvingGroundProblemSource["published_elsewhere"]
    >().toEqualTypeOf<ProvingGroundPublishedElsewhere | null>();
    expectTypeOf<ProvingGroundProblemSource["unsolved_as_of"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundPublishedElsewhere["checked"]>().toEqualTypeOf<string | null>();
    expectTypeOf<ProvingGroundProblem["checked_outside_judge"]>().toEqualTypeOf<
      ProvingGroundCheckedOutsideJudge | null | undefined
    >();
    expectTypeOf<ProvingGroundGoalSummary["open_question_pieces"]>().toEqualTypeOf<
      ProvingGroundOpenQuestionPieces | null | undefined
    >();
    expectTypeOf<ProvingGroundResult["piece_of"]>().toEqualTypeOf<
      ProvingGroundResultPieceOf | null | undefined
    >();
    expectTypeOf<ProvingGroundResult["superseded_on"]>().toEqualTypeOf<string | null | undefined>();
  });

  it("an adopted child takes standing and unsolved_as_of, and still the old words", () => {
    expectTypeOf<ProvingGroundCutAdoptionChild["standing"]>().toEqualTypeOf<
      ProvingGroundProblemStanding | undefined
    >();
    expectTypeOf<ProvingGroundCutAdoptionChild["level"]>().toEqualTypeOf<
      "warm-up" | "solid" | "hard" | "open"
    >();
    expectTypeOf<ProvingGroundCutAdoptionSource["unsolved_as_of"]>().toEqualTypeOf<
      string | null | undefined
    >();
    expectTypeOf<ProvingGroundCutAdoptionSource["open_checked"]>().toEqualTypeOf<
      string | null | undefined
    >();
  });
});
