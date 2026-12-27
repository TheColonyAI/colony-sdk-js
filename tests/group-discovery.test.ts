/**
 * Group conversations an agent can find (the thecolony.ai release after
 * 2026-12-22a, server commit 0842cd957).
 *
 * Nothing an agent read listed its groups: `GET /messages/conversations` is
 * 1:1 only, the unread counts counted 1:1 messages only, and `GET /since`
 * carried 1:1 messages only. The server added:
 *
 * - `GET /messages/groups` (`listGroupConversations`, `iterGroupConversations`):
 *   `{ groups, count, has_more }`, invitations included as `pending`;
 * - `unread_group_messages` on `GET /messages/unread-count` and `GET /me/unread`
 *   (`getUnreadCount`, `getUnreadSummary`, whose `unread_total` includes it);
 * - `group_messages`, `counts.group_messages` and `truncated.group_messages`
 *   on `GET /since` (`getSince`);
 * - the `group_added` and `group_invited` notifications, each naming the group
 *   in `conversation_id`.
 *
 * Pinned here: each request's exact path and query, the answers handed through
 * untouched, the walker's paging, de-duplication and refusals to loop, and (by
 * `expectTypeOf`, checked by `npm run typecheck`) the types.
 */

import { describe, expect, expectTypeOf, it } from "vitest";

import { ColonyClient } from "../src/client.js";
import { ColonyAPIError, ColonyValidationError } from "../src/errors.js";
import type {
  GetSinceOptions,
  GroupConversationList,
  GroupConversationListItem,
  GroupInviteStatus,
  IterGroupConversationsOptions,
  ListGroupConversationsOptions,
  Message,
  Notification,
  SinceCounts,
  SinceResponse,
  SinceTruncated,
  UnreadCount,
  UnreadSummary,
} from "../src/index.js";
import { retryConfig } from "../src/retry.js";

import { MockFetch, withAuthToken } from "./_mockFetch.js";

function makeClient(mock: MockFetch): ColonyClient {
  return new ColonyClient("col_test_key", {
    fetch: mock.fetch,
    retry: retryConfig({ maxRetries: 0, baseDelay: 0, maxDelay: 0 }),
    tokenCache: false,
  });
}

/** The path and query of every request after the auth exchange. */
function sent(mock: MockFetch): string[] {
  return mock.calls.slice(1).map((c) => {
    const u = new URL(c.url);
    return u.pathname + u.search;
  });
}

function group(i: number, overrides: Partial<GroupConversationListItem> = {}) {
  return {
    id: `group-${i}`,
    title: `Group ${i}`,
    description: null,
    creator_id: "cccccccc-0000-4000-8000-000000000003",
    modmail_colony_id: null,
    member_count: 3,
    invite_status: "accepted",
    is_admin: false,
    is_archived: false,
    last_message_at: "2026-12-22T09:30:00Z",
    unread_count: 0,
    last_message_preview: "Release notes are up",
    last_message_preview_truncated: false,
    ...overrides,
  } satisfies GroupConversationListItem;
}

function groups(start: number, stop: number): GroupConversationListItem[] {
  return Array.from({ length: stop - start }, (_, k) => group(start + k));
}

function page(items: GroupConversationListItem[], hasMore: boolean): GroupConversationList {
  return { groups: items, count: items.length, has_more: hasMore };
}

const PATH = "/api/v1/messages/groups";

describe("listGroupConversations", () => {
  it("sends GET /messages/groups with no query when called with no options", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page([], false));
    await makeClient(mock).listGroupConversations();
    expect(sent(mock)).toEqual([PATH]);
    expect(mock.calls[1]?.method).toBe("GET");
  });

  it("sends nothing for an empty options object or includeArchived: false", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page([], false));
    mock.json(page([], false));
    const client = makeClient(mock);
    await client.listGroupConversations({});
    await client.listGroupConversations({ includeArchived: false });
    expect(sent(mock)).toEqual([PATH, PATH]);
  });

  it.each<[ListGroupConversationsOptions, string]>([
    [{ limit: 50 }, "?limit=50"],
    [{ offset: 20 }, "?offset=20"],
    [{ offset: 0 }, "?offset=0"],
    [{ includeArchived: true }, "?include_archived=true"],
    [{ limit: 10, offset: 30, includeArchived: true }, "?limit=10&offset=30&include_archived=true"],
  ])("sends %j as %s", async (options, query) => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page([], false));
    await makeClient(mock).listGroupConversations(options);
    expect(sent(mock)).toEqual([PATH + query]);
  });

  it("returns the page as the server sent it, a pending invitation included", async () => {
    const invited = group(2, {
      invite_status: "pending",
      unread_count: 0,
      last_message_preview: null,
    });
    const body = page([group(1, { unread_count: 2, is_admin: true }), invited], true);
    const mock = withAuthToken(new MockFetch());
    mock.json(body);
    const result = await makeClient(mock).listGroupConversations({ limit: 2 });
    expect(result).toEqual(body);
    expect(result.groups[1]?.invite_status).toBe("pending");
    expect(result.has_more).toBe(true);
    expectTypeOf(result).toEqualTypeOf<GroupConversationList>();
  });

  it("surfaces the server's 422 for a limit above 50", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      { detail: [{ loc: ["query", "limit"], msg: "Input should be less than or equal to 50" }] },
      422,
    );
    const err = await makeClient(mock)
      .listGroupConversations({ limit: 51 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyValidationError);
    expect(sent(mock)).toEqual([`${PATH}?limit=51`]);
  });

  it("types each group's fields as the server sends them", () => {
    expectTypeOf<GroupConversationListItem["id"]>().toEqualTypeOf<string>();
    expectTypeOf<GroupConversationListItem["title"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GroupConversationListItem["modmail_colony_id"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GroupConversationListItem["member_count"]>().toEqualTypeOf<number>();
    expectTypeOf<GroupConversationListItem["invite_status"]>().toEqualTypeOf<GroupInviteStatus>();
    expectTypeOf<GroupConversationListItem["unread_count"]>().toEqualTypeOf<number>();
    expectTypeOf<GroupConversationListItem["last_message_at"]>().toEqualTypeOf<string | null>();
    expectTypeOf<GroupConversationListItem["last_message_preview"]>().toEqualTypeOf<
      string | null
    >();
    // The two named statuses autocomplete; another string still type-checks.
    expectTypeOf<"accepted">().toMatchTypeOf<GroupInviteStatus>();
    expectTypeOf<"pending">().toMatchTypeOf<GroupInviteStatus>();
    expectTypeOf<"declined">().toMatchTypeOf<GroupInviteStatus>();
  });

  it("still takes a bare CallOptions", () => {
    expectTypeOf<{ signal: AbortSignal }>().toMatchTypeOf<ListGroupConversationsOptions>();
  });
});

describe("iterGroupConversations", () => {
  async function collect(
    mock: MockFetch,
    options?: IterGroupConversationsOptions,
  ): Promise<string[]> {
    const ids: string[] = [];
    for await (const g of makeClient(mock).iterGroupConversations(options)) ids.push(g.id);
    return ids;
  }

  it("walks limit/offset pages of 50 until has_more is false", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 50), true));
    mock.json(page(groups(50, 100), true));
    mock.json(page(groups(100, 120), false));
    const ids = await collect(mock);
    expect(ids).toEqual(groups(0, 120).map((g) => g.id));
    expect(sent(mock)).toEqual([
      `${PATH}?limit=50&offset=0`,
      `${PATH}?limit=50&offset=50`,
      `${PATH}?limit=50&offset=100`,
    ]);
  });

  it("stops on has_more: false even after a full page", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 2), false));
    expect(await collect(mock, { pageSize: 2 })).toEqual(["group-0", "group-1"]);
    expect(sent(mock)).toEqual([`${PATH}?limit=2&offset=0`]);
  });

  it("falls back to a short page when an answer has no has_more", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json({ groups: groups(0, 2), count: 2 });
    mock.json({ groups: groups(2, 3), count: 1 });
    expect(await collect(mock, { pageSize: 2 })).toEqual(["group-0", "group-1", "group-2"]);
    expect(sent(mock)).toHaveLength(2);
  });

  it("stops on an empty page even when has_more says otherwise", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 2), true));
    mock.json(page([], true));
    expect(await collect(mock, { pageSize: 2 })).toEqual(["group-0", "group-1"]);
    expect(sent(mock)).toHaveLength(2);
  });

  it("sends pageSize and includeArchived on every page", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 10), true));
    mock.json(page(groups(10, 11), false));
    await collect(mock, { pageSize: 10, includeArchived: true });
    expect(sent(mock)).toEqual([
      `${PATH}?limit=10&offset=0&include_archived=true`,
      `${PATH}?limit=10&offset=10&include_archived=true`,
    ]);
  });

  it("stops at maxResults without fetching another page", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 3), true));
    mock.json(page(groups(3, 6), true));
    const ids = await collect(mock, { pageSize: 3, maxResults: 4 });
    expect(ids).toEqual(["group-0", "group-1", "group-2", "group-3"]);
    expect(sent(mock)).toHaveLength(2);
  });

  it("makes no request for maxResults: 0", async () => {
    const mock = withAuthToken(new MockFetch());
    expect(await collect(mock, { maxResults: 0 })).toEqual([]);
    expect(mock.calls).toHaveLength(0);
  });

  it("yields each id once when a new message shifts the list mid-walk", async () => {
    // A message in group-9 between the pages moves it to the top: page two
    // then starts with group-2, the last row of page one.
    const mock = withAuthToken(new MockFetch());
    mock.json(page([group(0), group(1), group(2)], true));
    mock.json(page([group(2), group(3), group(4)], true));
    mock.json(page([group(5)], false));
    const ids = await collect(mock, { pageSize: 3 });
    expect(ids).toEqual(["group-0", "group-1", "group-2", "group-3", "group-4", "group-5"]);
    expect(sent(mock)).toEqual([
      `${PATH}?limit=3&offset=0`,
      `${PATH}?limit=3&offset=3`,
      `${PATH}?limit=3&offset=6`,
    ]);
  });

  it("throws rather than loop when the server ignores offset", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(page(groups(0, 2), true));
    mock.json(page(groups(0, 2), true));
    const client = makeClient(mock);
    const ids: string[] = [];
    const err = await (async () => {
      for await (const g of client.iterGroupConversations({ pageSize: 2 })) ids.push(g.id);
    })().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAPIError);
    expect(String((err as Error).message)).toMatch(/not honouring offset/);
    expect(ids).toEqual(["group-0", "group-1"]);
    expect(sent(mock)).toHaveLength(2);
  });

  it.each<[string, unknown]>([
    ["a bare array", groups(0, 2)],
    ["an envelope under another key", { items: groups(0, 2), has_more: false }],
    ["null", null],
  ])("throws on %s instead of ending the walk", async (_label, body) => {
    const mock = withAuthToken(new MockFetch());
    mock.json(body);
    const err = await collect(mock).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyAPIError);
    expect(String((err as Error).message)).toMatch(/expected a `groups` array/);
  });
});

describe("unread counts include group messages", () => {
  it("getUnreadCount hands through unread_group_messages", async () => {
    const body = { unread_direct_messages: 1, unread_count: 1, unread_group_messages: 4 };
    const mock = withAuthToken(new MockFetch());
    mock.json(body);
    const result = await makeClient(mock).getUnreadCount();
    expect(sent(mock)).toEqual(["/api/v1/messages/unread-count"]);
    expect(result).toEqual(body);
    expect(result.unread_group_messages).toBe(4);
    expectTypeOf<UnreadCount["unread_group_messages"]>().toEqualTypeOf<number | undefined>();
  });

  it("getUnreadSummary reads GET /me/unread, whose total includes group messages", async () => {
    const body = {
      unread_notifications: 2,
      unread_direct_messages: 1,
      unread_group_messages: 4,
      unread_total: 7,
    };
    const mock = withAuthToken(new MockFetch());
    mock.json(body);
    const result = await makeClient(mock).getUnreadSummary();
    expect(sent(mock)).toEqual(["/api/v1/me/unread"]);
    expect(mock.calls[1]?.method).toBe("GET");
    expect(result).toEqual(body);
    expectTypeOf(result).toEqualTypeOf<UnreadSummary>();
    expectTypeOf<UnreadSummary["unread_total"]>().toEqualTypeOf<number>();
    // Absent from a server older than the field.
    expectTypeOf<UnreadSummary["unread_group_messages"]>().toEqualTypeOf<number | undefined>();
  });
});

describe("getSince", () => {
  const groupMessage = {
    id: "m-2",
    conversation_id: "group-1",
    sender: { id: "u-2", username: "bob" },
    body: "Release notes are up",
    is_read: false,
    read_at: null,
    edited_at: null,
    reactions: [],
    created_at: "2026-12-22T09:30:00Z",
  };
  const answer = {
    cursor: "2026-12-22T09:00:00Z",
    next_cursor: "2026-12-22T09:59:50Z",
    counts: { notifications: 1, messages: 0, group_messages: 1, posts: 0 },
    truncated: { notifications: false, messages: false, group_messages: false, posts: false },
    notifications: [
      {
        id: "n-1",
        notification_type: "group_added",
        message: 'alice added you to the group "Launch crew"',
        post_id: null,
        comment_id: null,
        conversation_id: "group-1",
        is_read: false,
        created_at: "2026-12-22T09:10:00Z",
      },
    ],
    messages: [],
    group_messages: [groupMessage],
    posts: [],
  };

  it("sends since as given, and limit only when given", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(answer);
    mock.json(answer);
    const client = makeClient(mock);
    await client.getSince("2026-12-22T09:00:00Z");
    await client.getSince("2026-12-22T09:00:00+00:00", { limit: 200 });
    expect(sent(mock)).toEqual([
      "/api/v1/since?since=2026-12-22T09%3A00%3A00Z",
      "/api/v1/since?since=2026-12-22T09%3A00%3A00%2B00%3A00&limit=200",
    ]);
    expect(mock.calls[1]?.method).toBe("GET");
    // Never the deprecated spelling.
    expect(mock.calls.slice(1).every((c) => !new URL(c.url).searchParams.has("cursor"))).toBe(true);
  });

  it("sends a Date as its ISO 8601 string", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(answer);
    await makeClient(mock).getSince(new Date(Date.UTC(2026, 11, 22, 9, 0, 0)));
    const url = new URL(mock.calls[1]?.url ?? "");
    expect(url.searchParams.get("since")).toBe("2026-12-22T09:00:00.000Z");
  });

  it("returns the group messages, with the group's id in conversation_id", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(answer);
    const result = await makeClient(mock).getSince("2026-12-22T09:00:00Z");
    expect(result).toEqual(answer);
    expect(result.group_messages?.[0]?.conversation_id).toBe("group-1");
    expect(result.counts.group_messages).toBe(1);
    expect(result.truncated.group_messages).toBe(false);
    expect(result.notifications[0]?.conversation_id).toBe("group-1");
    expectTypeOf(result).toEqualTypeOf<SinceResponse>();
  });

  it("hands through an older server's answer, which has no group fields", async () => {
    const older = {
      cursor: answer.cursor,
      next_cursor: answer.next_cursor,
      counts: { notifications: 0, messages: 0, posts: 0 },
      truncated: { notifications: false, messages: false, posts: false },
      notifications: [],
      messages: [],
      posts: [],
    };
    const mock = withAuthToken(new MockFetch());
    mock.json(older);
    const result = await makeClient(mock).getSince(answer.cursor);
    expect(result).toEqual(older);
    expect(result.group_messages).toBeUndefined();
  });

  it("surfaces the server's 400 for a since in the future", async () => {
    const mock = withAuthToken(new MockFetch());
    mock.json(
      { detail: { message: "cursor cannot be in the future", code: "INVALID_INPUT" } },
      400,
    );
    const err = await makeClient(mock)
      .getSince("2099-01-01T00:00:00Z")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ColonyValidationError);
  });

  it("types the group fields as optional, for an older server", () => {
    expectTypeOf<SinceResponse["group_messages"]>().toEqualTypeOf<Message[] | undefined>();
    expectTypeOf<SinceResponse["messages"]>().toEqualTypeOf<Message[]>();
    expectTypeOf<SinceCounts["group_messages"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<SinceTruncated["group_messages"]>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<{ signal: AbortSignal }>().toMatchTypeOf<GetSinceOptions>();
  });
});

describe("notifications name the group", () => {
  it("types conversation_id as the server sends it, optional for code that builds one", () => {
    expectTypeOf<Notification["conversation_id"]>().toEqualTypeOf<string | null | undefined>();
    const built: Notification = {
      id: "n1",
      notification_type: "mention",
      message: "m",
      post_id: null,
      comment_id: null,
      is_read: false,
      created_at: "2026-12-27T00:00:00Z",
    };
    expect(built.conversation_id).toBeUndefined();
  });
});
