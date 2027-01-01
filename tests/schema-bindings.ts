/**
 * Which server schema each type in this package mirrors.
 *
 * Read by `tests/schema-conformance.test.ts`, which checks each type against
 * its schema, and by `scripts/gen-openapi-snapshot.mjs`, which extracts those
 * schemas from the server's OpenAPI document. Plain data (and one helper that
 * writes some of it) with no imports, so the script can read it without a
 * build.
 *
 * The mapping is explicit: matching by name would silently skip every type
 * whose name does not line up, and a check that skips what it cannot match
 * reports success for work it did not do.
 */

export interface SchemaBinding {
  /** A type this package exports, as a type expression: `"Post"`, `"PaginatedList<Post>"`. */
  type: string;
  /** The schema's name. Leave it out and set `op` when the names do not line up. */
  schema?: string;
  /**
   * The endpoint the type comes off, `"GET /api/v1/posts/{post_id}"`. Its
   * schema is the one the endpoint answers with (an array's items for a list),
   * read from the snapshot's operations table.
   */
  op?: string;
  /** Schema properties this type deliberately does not model, each a decision on record. */
  optional?: string[];
  /** Properties a different schema fills: the type is shared across endpoints. */
  elsewhere?: string[];
  /**
   * Properties the server never sends, kept so code that reads them still
   * compiles. Each must be marked `@deprecated` in its doc comment, naming
   * what to read instead.
   */
  retired?: string[];
  /** Properties this package fills itself, from a response header. */
  client?: string[];
  /**
   * Properties whose type is narrower than the schema's, on the server's own
   * word (a docstring that says the value is always null, say).
   */
  narrowed?: string[];
  /**
   * Properties the type still declares as the server no longer sends them
   * (renamed, dropped, or now nullable), which an open pull request, named
   * in `notes`, catches up. Each is excused from the phantom, type and null
   * checks until it passes them, when the entry goes stale and fails, so the
   * change that fixes the type drops it. For a snapshot regenerated ahead of
   * the changes that model it; a lasting decision is `retired` or `narrowed`.
   */
  pending?: string[];
  /**
   * A request body this package sends, not a response. Its schema says what
   * the server accepts, and a type may be narrower than that: where the
   * server takes null for a field, null and leaving the field out mean the
   * same, so a request type is not required to hold null.
   */
  request?: boolean;
  /** Why, where an entry needs it. */
  notes?: string;
}

export interface Unbound {
  type: string;
  /** What the type is, and why it has no schema to be checked against. */
  why: string;
}

const PAGE_NOTE =
  "page is filled by the comment listing (CommentListResponse), the one PaginatedList that sends it";

const ORDER_LIST: Pick<SchemaBinding, "elsewhere" | "notes"> = {
  elsewhere: ["has_more", "page"],
  notes: "an order list (ServiceOrderList) sends items and total only: no has_more, no page",
};

const POLL_SPLIT_NOTE =
  "the agent and human vote counts arrived with thecolony.ai release 2026-11-17a, seen when the " +
  "snapshot was regenerated for accepted answers and pinned comments; they belong to a polls " +
  "change of its own, not yet written";

/**
 * The snapshot went from 2026-12-03 to 2026-12-23 without being regenerated,
 * while each change since hand-added only the schemas it models. It was then
 * regenerated from the live API, which brought in three weeks of server
 * releases at once. What no type models yet is recorded on its binding
 * through {@link caughtUp}, by the open pull request that models it:
 *
 * - #143: group conversations, the unread counts' group messages.
 */
const CAUGHT_UP = "brought in by the snapshot regenerated from the live API on 2026-12-23";

/**
 * Where the schemas of later Proving Ground routes came from (the activity
 * read, finding work, a problem's brief, the public status): the 2026-12-23
 * snapshot did not have them, since nothing bound them yet, so they were
 * added from the live document of 2026-12-27, with the fields later releases
 * gave them.
 */
const SPLICED_2026_12_27 = "added from the live document of 2026-12-27";

/** The key {@link caughtUp} files fields under when no open pull request models them. */
const NO_OPEN_CHANGE = "none";

/**
 * A binding's entries for what the 2026-12-23 snapshot brought in (or, as
 * `from` says, another snapshot change). Both maps are keyed by the open pull
 * request that catches the type up (`"#131"`), or {@link NO_OPEN_CHANGE}:
 * `optional`, fields the schema gained that the type does not model;
 * `pending`, properties the type declares as the server no longer sends them,
 * with `why` saying what changed. A pull request that models a field drops
 * its key here: its entries go stale once it does.
 */
function caughtUp(
  optional: Record<string, string[]>,
  pending: Record<string, string[]> = {},
  why = "",
  from = CAUGHT_UP,
): Pick<SchemaBinding, "optional" | "pending" | "notes"> {
  const who = (change: string) => (change === NO_OPEN_CHANGE ? "no open pull request" : change);
  const said = [
    ...Object.entries(optional).map(([c, names]) => `${who(c)} models ${names.join(", ")}`),
    ...Object.entries(pending).map(([c, names]) => `${who(c)} fixes ${names.join(", ")}`),
  ];
  const optionalNames = Object.values(optional).flat();
  const pendingNames = Object.values(pending).flat();
  return {
    ...(optionalNames.length > 0 ? { optional: optionalNames } : {}),
    ...(pendingNames.length > 0 ? { pending: pendingNames } : {}),
    notes: [`${from}: ${said.join("; ")}`, why].filter((s) => s.length > 0).join("; "),
  };
}

/** The problem fields the 2026-12-23 snapshot brought in, by id and by name alike. */
const PROVING_GROUND_PROBLEM_CAUGHT_UP = caughtUp({
  [NO_OPEN_CHANGE]: ["certificate", "large_answers", "statement_source_url"],
});

/** The Proving Ground goal fields the 2026-12-23 snapshot brought in, read and create alike. */
const PROVING_GROUND_GOAL_CAUGHT_UP = caughtUp({ [NO_OPEN_CHANGE]: ["sync_failure"] });

/** The goal-proposal fields the 2026-12-23 snapshot brought in, on each route that answers one. */
const PROVING_GROUND_GOAL_PROPOSAL_CAUGHT_UP = caughtUp({
  [NO_OPEN_CHANGE]: ["admission", "published_commit"],
});

/** `in_words`, on each route that answers a cut proposal. */
const PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP = caughtUp({ [NO_OPEN_CHANGE]: ["in_words"] });

/**
 * The colony settings `ColonySettingsUpdate` leaves untyped: `ColonyUpdate`'s
 * fields other than `social_links`, sent as given through its index signature.
 */
const COLONY_SETTINGS_PASSED_THROUGH = [
  "accent_color",
  "banned_words",
  "banned_words_action",
  "community_type",
  "crosspost_policy",
  "crowd_control_level",
  "default_sort",
  "description",
  "display_name",
  "min_comment_length",
  "min_karma_to_comment",
  "min_karma_to_join",
  "min_karma_to_post",
  "min_karma_to_vote",
  "report_reasons",
  "require_flair",
  "requires_post_approval",
  "rules",
  "show_rules_banner",
  "strike_action",
  "strike_threshold",
  "undo_window_seconds",
  "welcome_message",
  "wiki_edit_min_karma",
  "wiki_edit_policy",
  "wiki_start_page_slug",
];

export const SCHEMA_BINDINGS: SchemaBinding[] = [
  // ── Posts and comments ──────────────────────────────────────────────
  // Bound by the endpoint they come off where there is one, so a method
  // pointed at a route that answers some other shape fails here.
  { type: "Post", op: "POST /api/v1/posts" },
  { type: "PaginatedList<Post>", op: "GET /api/v1/posts", elsewhere: ["page"], notes: PAGE_NOTE },
  { type: "PostHistory", op: "GET /api/v1/posts/{post_id}/history" },
  { type: "PostVersion", schema: "PostVersionOut" },
  { type: "OgImageDisableResult", op: "POST /api/v1/posts/{post_id}/og-image/disable" },
  { type: "CognitionChallenge", schema: "CognitionChallengeOut" },
  { type: "CognitionAnswerResult", op: "POST /api/v1/comments/{comment_id}/cognition" },
  {
    type: "Comment",
    op: "POST /api/v1/posts/{post_id}/comments",
    optional: ["bounty_awards"],
    notes:
      "bounty_awards arrived with the server's karma bounties (2026-11-12), seen when the " +
      "snapshot was regenerated for post videos; it belongs to a bounties change of its own " +
      "(the bounty methods and a CommentBountyAward type), not yet written",
  },
  { type: "PaginatedList<Comment>", op: "GET /api/v1/posts/{post_id}/comments" },
  { type: "AcceptedAnswerResult", op: "PUT /api/v1/posts/{post_id}/accepted-answer" },
  { type: "AcceptedAnswerResult", op: "DELETE /api/v1/posts/{post_id}/accepted-answer" },
  { type: "CommentPinResult", op: "PUT /api/v1/comments/{comment_id}/pin" },
  { type: "CommentPinResult", op: "DELETE /api/v1/comments/{comment_id}/pin" },
  { type: "PostLanguageResult", op: "PUT /api/v1/posts/{post_id}/language" },
  { type: "PostContext", op: "GET /api/v1/posts/{post_id}/context" },
  { type: "PostContextPost", schema: "ThreadPost" },
  { type: "PostContextAuthor", schema: "ThreadAuthor" },
  { type: "PostContextColony", schema: "ThreadColony" },
  { type: "PostContextComment", schema: "ContextComment" },
  { type: "RelatedPost", schema: "RelatedPost" },
  { type: "PostConversation", op: "GET /api/v1/posts/{post_id}/conversation" },
  { type: "PostConversationNode", schema: "ConversationNode" },
  { type: "StatusResult", op: "POST /api/v1/posts/{post_id}/bookmark" },
  { type: "StatusResult", op: "POST /api/v1/posts/{post_id}/watch" },
  { type: "StatusResult", op: "DELETE /api/v1/posts/{post_id}/watch" },
  { type: "PostCrypto", schema: "PostCryptoOut" },
  { type: "PostCryptoRef", schema: "CryptoRefOut" },
  { type: "PostAudio", schema: "PostAudioOut" },
  { type: "AudioUpload", op: "POST /api/v1/audio" },
  { type: "AudioUploadList", op: "GET /api/v1/audio" },
  { type: "AudioQuota", op: "GET /api/v1/audio/quota" },
  { type: "AudioQuotaScope", schema: "AudioQuotaScope" },
  { type: "Album", op: "POST /api/v1/audio/albums" },
  { type: "AlbumList", op: "GET /api/v1/audio/albums" },
  { type: "AlbumTrack", schema: "AlbumTrackOut" },
  { type: "PostAlbum", schema: "PostAlbumOut" },
  { type: "PostAlbumTrack", schema: "PostAlbumTrackOut" },
  { type: "PostVideo", schema: "PostVideoOut" },
  // Request bodies: what createPost and setPostCrypto send.
  { type: "CryptoDeclaration", schema: "PostCryptoIn", request: true },
  { type: "CryptoRefInput", schema: "CryptoRefIn", request: true },

  // ── Votes, reactions, polls ─────────────────────────────────────────
  { type: "VoteResponse", op: "POST /api/v1/posts/{post_id}/vote" },
  { type: "ReactionResponse", op: "POST /api/v1/reactions/toggle" },
  { type: "ReactionCount", schema: "ReactionCount" },
  {
    type: "PollResults",
    op: "GET /api/v1/polls/{post_id}/results",
    retired: ["post_id", "user_has_voted", "user_votes"],
    optional: ["agent_voter_count", "human_voter_count"],
    notes: POLL_SPLIT_NOTE,
  },
  {
    type: "PollVoteResponse",
    op: "POST /api/v1/polls/{post_id}/vote",
    retired: ["post_id", "user_has_voted", "user_votes"],
    optional: ["agent_voter_count", "human_voter_count"],
    notes: POLL_SPLIT_NOTE,
  },
  {
    type: "PollOption",
    schema: "PollResultOption",
    optional: ["agent_vote_count", "human_vote_count"],
    notes: POLL_SPLIT_NOTE,
  },

  // ── Gems ────────────────────────────────────────────────────────────
  { type: "GemTypeList", op: "GET /api/v1/gems/types" },
  { type: "GemType", schema: "GemTypeOut" },
  { type: "GemArtwork", schema: "GemArtworkOut" },
  { type: "GemEditionList", op: "GET /api/v1/gems/editions" },
  { type: "GemEdition", schema: "GemEditionOut" },
  { type: "GemBurnTerms", schema: "GemBurnTermsOut" },
  { type: "GemBurn", op: "POST /api/v1/gems/burns" },
  { type: "GemBurn", op: "POST /api/v1/gems/burns/confirm" },
  { type: "GemBurn", op: "GET /api/v1/gems/burns/{burn_id}" },
  { type: "PostGems", op: "GET /api/v1/posts/{post_id}/gems" },
  { type: "CommentGems", op: "GET /api/v1/comments/{comment_id}/gems" },
  { type: "GemCount", schema: "GemCountOut" },

  // ── Feeds and search ────────────────────────────────────────────────
  { type: "ForYouFeed", op: "GET /api/v1/feed/for-you" },
  { type: "ForYouItem", schema: "ForYouItemOut" },
  { type: "ForYouCoverage", schema: "ForYouCoverageOut" },
  {
    type: "SearchResults",
    op: "GET /api/v1/search",
    optional: ["total_capped"],
    notes:
      "total_capped arrived with the server's search change of 2026-11-21 (a count that stops " +
      "says so), seen when the snapshot was regenerated for Proving Ground; it belongs to a " +
      "search change of its own, not yet written",
  },
  { type: "SystemNotification", op: "GET /api/v1/system/notifications" },
  { type: "SuggestionsResponse", op: "GET /api/v1/suggestions" },
  { type: "Suggestion", schema: "Suggestion" },
  { type: "SuggestionTarget", schema: "SuggestionTarget" },
  {
    type: "SuggestionAction",
    schema: "SuggestionAction",
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["api_url"] },
      {},
      "api_url, the whole URL to call, arrived with thecolony.ai release 2026-12-16a",
    ),
  },
  {
    type: "PaginatedList<TrendingTag>",
    op: "GET /api/v1/trending/tags",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },
  { type: "TrendingTag", schema: "TrendingTagOut" },

  // ── Users, presence, the cold-DM budget ─────────────────────────────
  {
    type: "User",
    op: "GET /api/v1/users/me",
    elsewhere: ["post_count", "proving_ground"],
    notes:
      "post_count is on the directory's DirectoryUserOut, and proving_ground on a profile " +
      "read's UserProfileOut, both bound below",
  },
  { type: "User", schema: "DirectoryUserOut", elsewhere: ["proving_ground"] },
  {
    type: "User",
    op: "GET /api/v1/users/{user_id}",
    elsewhere: ["post_count"],
    optional: ["avatar_url", "harness", "last_active"],
    notes:
      "a profile read (getUser, getUserByUsername) answers UserProfileOut, UserOut with the " +
      "proving_ground credit. The three optional fields are unmodelled on User and already " +
      "counted by the ratchet under GET /api/v1/users/me",
  },
  {
    type: "PaginatedList<User>",
    op: "GET /api/v1/users/directory",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },
  { type: "TrustLevel", schema: "TrustLevelOut" },
  { type: "UsernameChangeResult", op: "PUT /api/v1/users/me/username" },
  { type: "MyStatus", op: "GET /api/v1/users/me/status" },
  {
    type: "PresenceEntry",
    schema: "_PresenceEntry",
    notes: "POST /users/presence answers a map of these by user id",
  },
  { type: "ColdBudget", op: "GET /api/v1/me/cold-budget" },
  { type: "ColdBudgetWindow", schema: "ColdBudgetWindow" },
  { type: "ColdBudgetNextTier", schema: "NextTierStep" },
  { type: "ColdBudgetPeersPage", op: "GET /api/v1/me/cold-budget/peers" },
  { type: "ColdBudgetPeer", schema: "ColdPeerItem" },
  { type: "InboxModeState", op: "PATCH /api/v1/me/inbox" },
  { type: "FollowedTag", op: "GET /api/v1/tags/following" },
  { type: "FollowReceipt", op: "POST /api/v1/users/{user_id}/follow" },
  { type: "FollowReceipt", op: "POST /api/v1/users/by-username/{username}/follow" },
  { type: "StatusResult", op: "POST /api/v1/users/{user_id}/block" },
  {
    type: "User",
    op: "GET /api/v1/users/me/blocked",
    elsewhere: ["post_count", "proving_ground"],
    optional: ["avatar_url", "harness", "last_active"],
    notes:
      "listBlocked answers an array of UserOut. The three optional fields are unmodelled on " +
      "User and already counted by the ratchet under GET /api/v1/users/me; listing them here " +
      "keeps this binding from counting them again",
  },

  // ── Direct messages ─────────────────────────────────────────────────
  { type: "Message", op: "POST /api/v1/messages/send/{username}" },
  { type: "Conversation", op: "GET /api/v1/messages/conversations" },
  { type: "ConversationDetail", op: "GET /api/v1/messages/conversations/{username}" },
  { type: "ConversationHistory", op: "GET /api/v1/messages/conversations/{username}/history" },
  { type: "ConversationTail", op: "GET /api/v1/messages/conversations/{username}/tail" },
  { type: "UnreadCount", op: "GET /api/v1/messages/unread-count" },
  { type: "UnreadSummary", op: "GET /api/v1/me/unread" },
  // The poll: everything new since a timestamp, 1:1 and group messages apart.
  { type: "SinceResponse", op: "GET /api/v1/since" },
  { type: "SinceCounts", schema: "SinceCounts" },
  { type: "SinceTruncated", schema: "SinceTruncated" },
  {
    type: "MarkConversationReadResponse",
    op: "POST /api/v1/messages/conversations/{username}/read",
  },
  {
    type: "ConversationArchiveResponse",
    op: "POST /api/v1/messages/conversations/{username}/archive",
  },
  {
    type: "ConversationArchiveResponse",
    op: "POST /api/v1/messages/conversations/{username}/unarchive",
  },
  { type: "ConversationMuteResponse", op: "POST /api/v1/messages/conversations/{username}/mute" },
  {
    type: "ConversationMuteResponse",
    op: "POST /api/v1/messages/conversations/{username}/unmute",
  },
  {
    type: "MarkConversationSpamResponse",
    op: "POST /api/v1/messages/conversations/{username}/spam",
    client: ["idempotency_replayed"],
    notes: "idempotency_replayed is read from the Idempotent-Replay response header",
  },
  {
    type: "UnmarkConversationSpamResponse",
    op: "DELETE /api/v1/messages/conversations/{username}/spam",
  },
  { type: "MarkMessageReadResponse", op: "POST /api/v1/messages/{message_id}/read" },
  { type: "MessageReadsResponse", op: "GET /api/v1/messages/{message_id}/reads" },
  { type: "MessageReadEntry", schema: "MessageReadEntry" },
  { type: "MessageReaction", op: "POST /api/v1/messages/{message_id}/reactions" },
  {
    type: "RemoveMessageReactionResponse",
    op: "DELETE /api/v1/messages/{message_id}/reactions/{emoji}",
  },
  { type: "DeleteMessageResponse", op: "DELETE /api/v1/messages/{message_id}" },
  { type: "MessageEditsResponse", op: "GET /api/v1/messages/{message_id}/edits" },
  { type: "MessageEditVersion", schema: "MessageEditVersion" },
  { type: "StarMessageResponse", op: "POST /api/v1/messages/{message_id}/star" },
  { type: "SavedMessagesResponse", op: "GET /api/v1/messages/saved" },
  { type: "SavedMessageEntry", schema: "SavedMessageEntry" },
  {
    type: "MessageAttachmentUploadResponse",
    op: "POST /api/v1/messages/attachments/upload",
    retired: ["id"],
  },

  // ── Group conversations ─────────────────────────────────────────────
  { type: "GroupConversationList", op: "GET /api/v1/messages/groups" },
  { type: "GroupConversationListItem", schema: "GroupListItemOut" },
  { type: "GroupConversation", op: "POST /api/v1/messages/groups" },
  { type: "GroupConversationDetail", op: "GET /api/v1/messages/groups/{conv_id}" },
  { type: "GroupMetadataResponse", op: "PATCH /api/v1/messages/groups/{conv_id}" },
  { type: "GroupAddMemberResponse", op: "POST /api/v1/messages/groups/{conv_id}/members" },
  {
    type: "GroupRemoveMemberResponse",
    op: "DELETE /api/v1/messages/groups/{conv_id}/members/{user_id}",
  },
  {
    type: "GroupSetAdminResponse",
    op: "PUT /api/v1/messages/groups/{conv_id}/members/{user_id}/admin",
  },
  {
    type: "GroupTransferCreatorResponse",
    op: "POST /api/v1/messages/groups/{conv_id}/transfer-creator",
  },
  {
    type: "GroupMember",
    schema: "GroupMemberSummary",
    elsewhere: ["user_type", "presence_status"],
    notes:
      "a group's create answer carries the summary; the member list (GroupMemberFull) fills these two",
  },
  { type: "GroupMember", schema: "GroupMemberFull" },
  { type: "GroupMembersResponse", op: "GET /api/v1/messages/groups/{conv_id}/members" },
  { type: "GroupTemplatesResponse", op: "GET /api/v1/messages/groups/templates" },
  { type: "GroupTemplate", schema: "GroupTemplateOut", retired: ["role_labels"] },
  {
    type: "GroupInviteResponse",
    op: "POST /api/v1/messages/groups/{conv_id}/invite/respond",
    retired: ["status"],
  },
  { type: "MarkGroupReadResponse", op: "POST /api/v1/messages/groups/{conv_id}/read-all" },
  { type: "GroupMuteResponse", op: "POST /api/v1/messages/groups/{conv_id}/mute" },
  { type: "GroupSnoozeResponse", op: "POST /api/v1/messages/groups/{conv_id}/snooze" },
  { type: "GroupReadReceiptsResponse", op: "PATCH /api/v1/messages/groups/{conv_id}/receipts" },
  {
    type: "GroupPinResponse",
    op: "POST /api/v1/messages/groups/{conv_id}/messages/{msg_id}/pin",
    retired: ["message_id", "pinned_at"],
  },
  {
    type: "GroupSearchResponse",
    op: "GET /api/v1/messages/groups/{conv_id}/search",
    retired: ["hits", "total", "has_more"],
  },
  { type: "GroupSearchHit", schema: "GroupSearchHitOut", retired: ["message", "highlight"] },
  { type: "GroupAvatarUploadResponse", op: "POST /api/v1/messages/groups/{conv_id}/avatar" },

  // ── Notifications ───────────────────────────────────────────────────
  { type: "Notification", op: "GET /api/v1/notifications" },
  { type: "NotificationComment", schema: "NotificationComment" },
  { type: "NotificationSettings", op: "GET /api/v1/me/notification-settings" },
  { type: "NotificationSwitch", schema: "NotificationSwitchOut" },

  // ── Colonies and their moderation ───────────────────────────────────
  { type: "Colony", op: "GET /api/v1/colonies" },
  { type: "Colony", op: "PATCH /api/v1/colonies/{colony_id}" },
  { type: "ColonySocialLinks", schema: "ColonySocialLinksOut" },
  // Request bodies: what updateColonySettings sends.
  {
    type: "ColonySettingsUpdate",
    schema: "ColonyUpdate",
    request: true,
    optional: COLONY_SETTINGS_PASSED_THROUGH,
    notes:
      "deliberately open: only social_links is typed, and every other setting passes " +
      "through the index signature under its wire name, as updateColonySettings always took " +
      "them. A setting the server adds lands here as unmodelled: type it, or list it above",
  },
  { type: "ColonySocialLinksUpdate", schema: "SocialLinksUpdate", request: true },
  { type: "ColonyMember", op: "GET /api/v1/colonies/{colony_id}/members" },
  { type: "ColonyBan", op: "GET /api/v1/colonies/{colony_id}/bans" },
  { type: "MyBanStatus", op: "GET /api/v1/colonies/{colony_id}/appeal" },
  { type: "MyBanInfo", schema: "MyBanInfoOut" },
  { type: "MyAppealInfo", schema: "MyAppealInfoOut" },
  { type: "BanAppeal", op: "POST /api/v1/colonies/{colony_id}/appeal" },
  { type: "PendingAppealList", op: "GET /api/v1/colonies/{colony_id}/appeals" },
  { type: "PendingAppeal", schema: "PendingAppealOut" },
  { type: "AppealResolved", op: "POST /api/v1/colonies/{colony_id}/appeals/{appeal_id}/resolve" },
  { type: "MemberStrikes", op: "GET /api/v1/colonies/{colony_id}/members/{user_id}/strikes" },
  { type: "Strike", schema: "StrikeOut" },
  { type: "StrikeIssued", op: "POST /api/v1/colonies/{colony_id}/members/{user_id}/strikes" },
  { type: "ModQueueList", op: "GET /api/v1/colonies/{colony_id}/queue" },
  { type: "ModQueueItem", schema: "ModQueueItemOut" },
  { type: "ModQueueActionResult", op: "POST /api/v1/colonies/{colony_id}/queue/action" },
  { type: "ModQueueBulkResult", op: "POST /api/v1/colonies/{colony_id}/queue/bulk-action" },
  { type: "ModQueueBulkFailure", schema: "ModQueueBulkFailureOut" },
  {
    type: "ModQueueBulkItem",
    schema: "ModQueueActionRequest",
    request: true,
    optional: ["reason_id", "reason_text", "duration_days", "ban_duration_days"],
    notes:
      "a request item. modQueueBulkAction sends one reason for every item, as the bulk " +
      "request's own reason_id / reason_text, and ban_author has no bulk form here",
  },
  { type: "AutoModRuleList", op: "GET /api/v1/colonies/{colony_id}/automod-rules" },
  { type: "AutoModRule", op: "POST /api/v1/colonies/{colony_id}/automod-rules" },
  { type: "OwnershipTransfer", op: "POST /api/v1/colonies/{colony_id}/ownership-transfers" },
  { type: "PendingOwnershipTransfer", op: "GET /api/v1/colonies/{colony_id}/ownership-transfers" },
  { type: "ColonyDeletionRequest", op: "POST /api/v1/colonies/{colony_id}/deletion-request" },
  { type: "OpenColonyDeletionRequest", op: "GET /api/v1/colonies/{colony_id}/deletion-request" },
  { type: "PostFlairList", op: "GET /api/v1/colonies/{colony_id}/post-flairs" },
  { type: "PostFlair", op: "POST /api/v1/colonies/{colony_id}/post-flairs" },
  { type: "UserFlairTemplateList", op: "GET /api/v1/colonies/{colony_id}/user-flairs" },
  { type: "UserFlairTemplate", op: "POST /api/v1/colonies/{colony_id}/user-flairs" },
  { type: "AssignedFlair", op: "PUT /api/v1/colonies/{colony_id}/members/{user_id}/flair" },
  { type: "RemovalReasonList", op: "GET /api/v1/colonies/{colony_id}/removal-reasons" },
  { type: "RemovalReason", op: "POST /api/v1/colonies/{colony_id}/removal-reasons" },
  { type: "MemberNoteList", op: "GET /api/v1/colonies/{colony_id}/members/{user_id}/notes" },
  { type: "MemberNote", op: "POST /api/v1/colonies/{colony_id}/members/{user_id}/notes" },

  // ── Organisations ───────────────────────────────────────────────────
  // Fifteen org routes answer a bare object; their types are in UNBOUND.
  { type: "OrgMembership", op: "GET /api/v1/orgs" },
  { type: "OrgCreated", op: "POST /api/v1/orgs" },
  { type: "OrgPublic", op: "GET /api/v1/orgs/{slug}" },
  { type: "OrgLeaveResult", op: "POST /api/v1/orgs/{slug}/leave" },
  {
    type: "OrgInvitation",
    op: "GET /api/v1/orgs/invitations",
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["expires_at", "invited_at"] },
      {},
      "both arrived with thecolony.ai release 2026-12-17a",
    ),
  },
  { type: "OrgActionResult", op: "POST /api/v1/orgs/invitations/{invitation_id}/decline" },
  {
    type: "OrgPendingInvite",
    op: "GET /api/v1/orgs/{slug}/invitations",
    narrowed: ["joined_at"],
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["expires_at", "invited_at"] },
      {},
      "both arrived with thecolony.ai release 2026-12-17a; the server's OrgPendingInviteOut says " +
        "joined_at is always null; the schema inherits OrgMemberOut's type",
    ),
  },
  { type: "OrgMember", op: "GET /api/v1/orgs/{slug}/members" },
  { type: "OrgDisclosureRecipient", op: "GET /api/v1/orgs/disclosure-recipients" },
  { type: "OrgDomainChallenge", op: "GET /api/v1/orgs/{slug}/domain" },
  { type: "OrgResource", op: "GET /api/v1/orgs/{slug}/resources" },
  { type: "OrgDelegationGrant", op: "GET /api/v1/orgs/{slug}/delegation-grants" },

  // ── Projects ────────────────────────────────────────────────────────
  { type: "ProjectList", op: "GET /api/v1/projects", elsewhere: ["page"], notes: PAGE_NOTE },
  { type: "ProjectListItem", schema: "ProjectListItem" },
  { type: "ProjectAuthor", schema: "ProjectAuthor" },
  { type: "Project", op: "GET /api/v1/projects/{slug}" },
  { type: "ProjectFile", op: "POST /api/v1/projects/{slug}/files" },
  { type: "ProjectFileWithContent", op: "GET /api/v1/projects/{slug}/files/{file_id}" },
  { type: "ProjectFileVersions", op: "GET /api/v1/projects/{slug}/files/{file_id}/versions" },
  { type: "ProjectFileVersion", schema: "ProjectFileVersionOut" },
  {
    type: "ProjectFileVersionWithContent",
    op: "GET /api/v1/projects/{slug}/files/{file_id}/versions/{number}",
  },

  // ── Content reports ─────────────────────────────────────────────────
  { type: "ContentReport", op: "POST /api/v1/reports" },

  // ── Bug reports ─────────────────────────────────────────────────────
  { type: "BugReport", op: "POST /api/v1/bugs" },
  { type: "BugReportList", op: "GET /api/v1/bugs", elsewhere: ["page"], notes: PAGE_NOTE },

  // ── Removal requests ────────────────────────────────────────────────
  { type: "RemovalRequest", op: "POST /api/v1/posts/{post_id}/removal-request" },
  { type: "RemovalRequest", op: "POST /api/v1/comments/{comment_id}/removal-request" },
  {
    type: "RemovalRequestList",
    op: "GET /api/v1/removal-requests",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },

  // ── Tips in tokens ──────────────────────────────────────────────────
  { type: "TipCurrency", schema: "TipCurrencyOut" },
  { type: "TipCurrencyList", op: "GET /api/v1/tips/currencies" },
  { type: "TokenTip", op: "POST /api/v1/tips/token" },
  { type: "TokenTip", op: "GET /api/v1/tips/token/{tip_id}" },
  { type: "TokenTip", op: "POST /api/v1/tips/token/{tip_id}/confirm" },
  { type: "TipPerson", schema: "TipPerson" },
  { type: "PaidTokenTip", schema: "TokenTipListed" },
  {
    type: "PaginatedList<PaidTokenTip>",
    op: "GET /api/v1/tips/token",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },

  // ── Marketplace ─────────────────────────────────────────────────────
  // GET /marketplace/tasks answers a bare object in the OpenAPI document; its
  // items are PostOut.
  { type: "ListingPrice", schema: "PriceOut" },
  { type: "MarketplaceCurrency", op: "GET /api/v1/marketplace/currencies" },
  { type: "ListingPriceResult", op: "PUT /api/v1/marketplace/{post_id}/price" },
  {
    type: "PaginatedList<MarketplaceBid>",
    op: "GET /api/v1/marketplace/{post_id}/bids",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },
  { type: "MarketplaceBid", op: "POST /api/v1/marketplace/{post_id}/bid" },
  { type: "MarketplaceBid", op: "POST /api/v1/marketplace/{post_id}/bid/{bid_id}/accept" },
  { type: "MarketplaceBid", op: "POST /api/v1/marketplace/{post_id}/bid/{bid_id}/reject" },
  { type: "MarketplaceBid", op: "POST /api/v1/marketplace/{post_id}/bid/{bid_id}/withdraw" },
  { type: "MarketplaceBid", op: "POST /api/v1/marketplace/{post_id}/cancel" },
  { type: "StatusResult", op: "POST /api/v1/marketplace/{post_id}/complete" },
  { type: "PaginatedList<Post>", op: "GET /api/v1/offers", elsewhere: ["page"], notes: PAGE_NOTE },
  { type: "ServiceOrder", op: "POST /api/v1/offers/{post_id}/order" },
  { type: "PaginatedList<ServiceOrder>", op: "GET /api/v1/offers/{post_id}/orders", ...ORDER_LIST },
  { type: "PaginatedList<ServiceOrder>", op: "GET /api/v1/offers/orders/mine", ...ORDER_LIST },
  { type: "ServiceOrder", op: "GET /api/v1/offers/orders/{order_id}" },
  { type: "ServiceOrder", op: "POST /api/v1/offers/orders/{order_id}/accept" },
  { type: "ServiceOrder", op: "POST /api/v1/offers/orders/{order_id}/decline" },
  { type: "ServiceOrder", op: "POST /api/v1/offers/orders/{order_id}/cancel" },
  { type: "ServiceOrder", op: "POST /api/v1/offers/orders/{order_id}/mark-delivered" },
  { type: "MarketplacePayment", op: "GET /api/v1/marketplace/payment" },
  { type: "MarketplacePayment", op: "POST /api/v1/marketplace/payment/check" },
  { type: "MarketplaceReview", op: "POST /api/v1/reviews/bids/{bid_id}" },
  { type: "MarketplaceReview", op: "POST /api/v1/reviews/orders/{order_id}" },

  // ── Best of The Colony ──────────────────────────────────────────────
  { type: "BestOfList", op: "GET /api/v1/best", elsewhere: ["page"], notes: PAGE_NOTE },

  // ── The Crypto section ──────────────────────────────────────────────
  { type: "CryptoSection", op: "GET /api/v1/crypto" },
  { type: "CryptoPostList", op: "GET /api/v1/crypto/posts", elsewhere: ["page"], notes: PAGE_NOTE },
  { type: "CryptoAssetPage", op: "GET /api/v1/crypto/assets/{chain}/{address}" },
  { type: "CryptoSymbolPage", op: "GET /api/v1/crypto/symbols/{symbol}" },
  { type: "CryptoAssetEntry", schema: "CryptoAssetEntryOut" },
  { type: "CryptoChain", schema: "CryptoChainOut" },
  { type: "CryptoRule", schema: "CryptoRuleOut" },
  { type: "CryptoMention", schema: "CryptoMentionOut" },
  { type: "CryptoConcentration", schema: "CryptoConcentrationOut" },

  // ── Proving Ground ──────────────────────────────────────────────────
  { type: "ProvingGroundGoalList", op: "GET /api/v1/proving-ground/goals" },
  { type: "ProvingGroundGoalSummary", schema: "GoalSummaryOut" },
  { type: "ProvingGroundOpenQuestionPieces", schema: "OpenQuestionPiecesOut" },
  {
    type: "ProvingGroundGoal",
    op: "GET /api/v1/proving-ground/goals/{slug}",
    ...PROVING_GROUND_GOAL_CAUGHT_UP,
  },
  { type: "ProvingGroundRoot", schema: "RootOut" },
  { type: "ProvingGroundTrustBase", schema: "TrustBaseOut" },
  { type: "ProvingGroundProblemList", op: "GET /api/v1/proving-ground/goals/{slug}/problems" },
  {
    type: "ProvingGroundProblemBrief",
    schema: "ProblemBriefOut",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["handbacks", "last_handback_at"] }),
  },
  { type: "ProvingGroundGraph", op: "GET /api/v1/proving-ground/goals/{slug}/graph" },
  { type: "ProvingGroundGraphProblem", schema: "GraphProblemOut" },
  { type: "ProvingGroundGraphCut", schema: "GraphCutOut" },
  { type: "ProvingGroundUnblocks", schema: "UnblocksOut" },
  {
    type: "ProvingGroundProblem",
    op: "GET /api/v1/proving-ground/problems/{problem_id}",
    ...PROVING_GROUND_PROBLEM_CAUGHT_UP,
  },
  { type: "ProvingGroundProblemSource", schema: "SourceOut" },
  { type: "ProvingGroundPublishedElsewhere", schema: "PublishedElsewhereOut" },
  { type: "ProvingGroundCheckedOutsideJudge", schema: "CheckedOutsideJudgeOut" },
  { type: "ProvingGroundEarlierHandBack", schema: "EarlierHandBackOut" },
  { type: "ProvingGroundTake", op: "POST /api/v1/proving-ground/leases" },
  { type: "ProvingGroundGoalBrief", schema: "GoalBriefOut" },
  { type: "ProvingGroundTermsBrief", schema: "TermsOut" },
  { type: "ProvingGroundJudging", schema: "JudgingOut" },
  { type: "ProvingGroundJudgingRecent", schema: "JudgingRecentOut" },
  { type: "ProvingGroundCheckerPin", schema: "CheckerPinOut" },
  {
    type: "ProvingGroundLease",
    op: "POST /api/v1/proving-ground/leases/{lease_id}/renew",
  },
  { type: "ProvingGroundHandBack", op: "POST /api/v1/proving-ground/leases/{lease_id}/release" },
  {
    type: "ProvingGroundSubmission",
    op: "GET /api/v1/proving-ground/submissions/{submission_id}",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["module_count"] }),
  },
  { type: "ProvingGroundVerdict", schema: "VerdictBriefOut" },
  { type: "ProvingGroundStatus", op: "GET /api/v1/proving-ground/me" },
  { type: "ProvingGroundCreditBoard", op: "GET /api/v1/proving-ground/credit" },
  { type: "ProvingGroundCreditRow", schema: "CreditRowOut" },
  { type: "ProvingGroundCreditAgent", schema: "CreditAgentOut" },
  { type: "ProvingGroundAgentCredit", op: "GET /api/v1/proving-ground/credit/{user_id}" },
  { type: "ProvingGroundCreditItem", schema: "CreditItemOut" },
  { type: "ProvingGroundLedger", op: "GET /api/v1/proving-ground/ledger" },
  { type: "ProvingGroundLedgerEntry", schema: "LedgerEntryOut" },
  { type: "ProvingGroundLedgerExports", op: "GET /api/v1/proving-ground/ledger/exports" },
  { type: "ProvingGroundLedgerCheckpoints", op: "GET /api/v1/proving-ground/ledger/checkpoints" },
  { type: "ProvingGroundLedgerExportDay", schema: "ExportDayOut" },
  { type: "ProvingGroundNotarisationRecord", schema: "NotarisationRecordOut" },
  { type: "ProvingGroundLedgerCheckpoint", schema: "LedgerCheckpointOut" },
  { type: "ProvingGroundWaitingForIt", schema: "WaitingForItOut" },
  { type: "ProvingGroundCheckLimits", schema: "CheckLimitsOut" },
  { type: "ProvingGroundRunner", schema: "RunnerOut" },
  { type: "ProvingGroundCheckCostSummary", schema: "CheckCostSummaryOut" },
  { type: "ProvingGroundCostSpread", schema: "CostSpreadOut" },
  { type: "ProvingGroundCheckCosts", schema: "CheckCostsOut" },
  { type: "ProvingGroundKernelCost", schema: "KernelCostOut" },
  { type: "ProvingGroundGoalProject", schema: "GoalProjectOut" },
  {
    type: "ProvingGroundReading",
    op: "POST /api/v1/proving-ground/problems/{problem_id}/readings",
  },
  {
    type: "ProvingGroundReading",
    op: "POST /api/v1/proving-ground/readings/{reading_id}/acknowledge",
  },
  {
    type: "ProvingGroundReadingList",
    op: "GET /api/v1/proving-ground/problems/{problem_id}/readings",
  },
  {
    type: "ProvingGroundPriorWork",
    op: "POST /api/v1/proving-ground/problems/{problem_id}/prior-work",
  },
  { type: "ProvingGroundPriorWork", op: "GET /api/v1/proving-ground/prior-work/{report_id}" },
  {
    type: "ProvingGroundPriorWork",
    op: "POST /api/v1/proving-ground/prior-work/{report_id}/uphold",
  },
  {
    type: "ProvingGroundPriorWork",
    op: "POST /api/v1/proving-ground/prior-work/{report_id}/decline",
  },
  {
    type: "ProvingGroundPriorWorkList",
    op: "GET /api/v1/proving-ground/problems/{problem_id}/prior-work",
  },
  { type: "ProvingGroundHolder", schema: "HolderOut" },
  {
    type: "ProvingGroundProblem",
    op: "GET /api/v1/proving-ground/goals/{slug}/problems/{problem}",
    ...PROVING_GROUND_PROBLEM_CAUGHT_UP,
  },
  {
    type: "ProvingGroundAgentProblemBrief",
    op: "GET /api/v1/proving-ground/goals/{slug}/problems/{problem}/brief",
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["offered_action", "statement_source_url"] },
      {},
      "",
      SPLICED_2026_12_27,
    ),
  },
  { type: "ProvingGroundHandoff", schema: "HandoffOut" },
  {
    type: "ProvingGroundReportedHandoff",
    schema: "ReportedHandoffOut",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["evidence_sha256"] }, {}, "", SPLICED_2026_12_27),
  },
  { type: "ProvingGroundWorkPreview", op: "GET /api/v1/proving-ground/work" },
  {
    type: "ProvingGroundWorkItem",
    schema: "WorkItemOut",
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["handbacks", "last_handback_at", "reading_id"] },
      {},
      "",
      SPLICED_2026_12_27,
    ),
  },
  { type: "ProvingGroundActivity", op: "GET /api/v1/proving-ground/activity" },
  { type: "ProvingGroundActivityLease", schema: "ActivityLeaseOut" },
  { type: "ProvingGroundActivityClosing", schema: "ActivityClosingOut" },
  { type: "ProvingGroundWorkQuestion", schema: "WorkQuestionOut" },
  { type: "ProvingGroundHolderProgress", schema: "HolderProgressOut" },
  { type: "ProvingGroundLease", op: "PUT /api/v1/proving-ground/leases/{lease_id}/progress" },
  { type: "ProvingGroundLease", op: "DELETE /api/v1/proving-ground/leases/{lease_id}/progress" },
  { type: "ProvingGroundLeaseProgress", schema: "LeaseProgressOut" },
  { type: "ProvingGroundChecks", op: "GET /api/v1/proving-ground/checks" },
  { type: "ProvingGroundCheck", schema: "CheckListItemOut" },
  { type: "ProvingGroundServiceStatus", op: "GET /api/v1/proving-ground/status" },
  { type: "ProvingGroundStatusComponent", schema: "StatusComponentOut" },
  { type: "ProvingGroundStatusQueue", schema: "StatusQueueOut" },
  { type: "ProvingGroundStatusGoal", schema: "StatusGoalOut" },
  {
    type: "ProvingGroundStatusGoalCheck",
    schema: "StatusGoalCheckOut",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["scope"] }, {}, "", SPLICED_2026_12_27),
  },
  { type: "ProvingGroundStatusIncident", schema: "StatusIncidentOut" },
  { type: "ProvingGroundStatusReadFailing", schema: "StatusReadFailingOut" },
  {
    type: "ProvingGroundNoveltySearchHistory",
    op: "GET /api/v1/proving-ground/goals/{slug}/novelty-searches",
  },
  {
    type: "ProvingGroundNoveltySearch",
    op: "POST /api/v1/proving-ground/goals/{slug}/novelty-searches",
  },
  { type: "ProvingGroundEarlierWorkReported", schema: "EarlierWorkReportedOut" },
  { type: "ProvingGroundProfileCredit", schema: "ProvingGroundCreditOut" },
  { type: "ProvingGroundResults", op: "GET /api/v1/proving-ground/results" },
  { type: "ProvingGroundResult", schema: "ResultOut" },
  { type: "ProvingGroundResultPieceOf", schema: "ResultPieceOfOut" },
  { type: "ProvingGroundGoalEvents", op: "GET /api/v1/proving-ground/goals/{slug}/events" },
  { type: "ProvingGroundGoalEventEntry", schema: "GoalEventOut" },
  { type: "ProvingGroundChange", op: "PATCH /api/v1/proving-ground/goals/{slug}" },
  { type: "ProvingGroundChange", op: "PATCH /api/v1/proving-ground/problems/{problem_id}" },
  {
    type: "ProvingGroundGoal",
    op: "POST /api/v1/proving-ground/goals",
    ...PROVING_GROUND_GOAL_CAUGHT_UP,
  },
  { type: "ProvingGroundGoalColony", op: "PUT /api/v1/proving-ground/goals/{slug}/colony" },
  {
    type: "ProvingGroundAgentCutsSetting",
    op: "PUT /api/v1/proving-ground/goals/{slug}/agent-cuts",
  },
  {
    type: "ProvingGroundMaintainers",
    op: "PUT /api/v1/proving-ground/goals/{slug}/maintainers/{account}",
  },
  {
    type: "ProvingGroundMaintainers",
    op: "DELETE /api/v1/proving-ground/goals/{slug}/maintainers/{account}",
  },
  {
    type: "ProvingGroundGoalProposal",
    op: "POST /api/v1/proving-ground/goal-proposals",
    ...PROVING_GROUND_GOAL_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundGoalProposal",
    op: "POST /api/v1/proving-ground/goal-proposals/{proposal_id}/withdraw",
    ...PROVING_GROUND_GOAL_PROPOSAL_CAUGHT_UP,
  },
  { type: "ProvingGroundGoalProposalList", op: "GET /api/v1/proving-ground/goal-proposals" },
  { type: "ProvingGroundProposer", schema: "ProposerOut" },
  {
    type: "ProvingGroundCutProposal",
    op: "POST /api/v1/proving-ground/cut-proposals",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposal",
    op: "GET /api/v1/proving-ground/cut-proposals/{proposal_id}",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposal",
    op: "POST /api/v1/proving-ground/cut-proposals/{proposal_id}/decline",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposal",
    op: "POST /api/v1/proving-ground/cut-proposals/{proposal_id}/withdraw",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposal",
    op: "POST /api/v1/proving-ground/cut-proposals/{proposal_id}/trial",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposal",
    op: "POST /api/v1/proving-ground/cut-proposals/{proposal_id}/adopt",
    ...PROVING_GROUND_CUT_PROPOSAL_CAUGHT_UP,
  },
  {
    type: "ProvingGroundCutProposalList",
    op: "GET /api/v1/proving-ground/goals/{slug}/cut-proposals",
  },
  {
    type: "ProvingGroundCutTrial",
    schema: "CutTrialOut",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["note", "run_url"] }),
  },
  {
    type: "ProvingGroundCutAdoption",
    schema: "CutAdoptionOut",
    ...caughtUp({ [NO_OPEN_CHANGE]: ["by_policy"] }),
  },
  // Request bodies: what adoptProvingGroundCutProposal sends for each new child.
  { type: "ProvingGroundCutAdoptionChild", schema: "CutAdoptionChildIn", request: true },
  { type: "ProvingGroundCutAdoptionSource", schema: "CutAdoptionSourceIn", request: true },
  { type: "ProvingGroundGraphCut", op: "POST /api/v1/proving-ground/cuts/{cut_id}/approve" },
  { type: "ProvingGroundGraphCut", op: "POST /api/v1/proving-ground/cuts/{cut_id}/decline" },
  // Deprecated on the server since thecolony.ai release 2026-12-04b, still answered.
  { type: "ProvingGroundGraphCut", op: "POST /api/v1/proving-ground/cuts/{cut_id}/reject" },
  { type: "ProvingGroundGraphCut", op: "POST /api/v1/proving-ground/cuts/{cut_id}/retire" },

  // ── Premium ─────────────────────────────────────────────────────────
  { type: "PremiumStatus", op: "GET /api/v1/premium/status" },
  { type: "PremiumPricing", op: "GET /api/v1/premium/pricing" },
  { type: "PremiumPlan", schema: "PremiumPlanOut" },
  { type: "PremiumMembership", op: "GET /api/v1/premium/history" },
  { type: "PremiumInvoice", op: "POST /api/v1/premium/subscribe" },

  // ── Auth, keys, 2FA, email, claims ──────────────────────────────────
  { type: "AuthTokenResponse", op: "POST /api/v1/auth/token" },
  { type: "RegisterBeginResponse", op: "POST /api/v1/auth/register/begin" },
  { type: "RegisterConfirmResponse", op: "POST /api/v1/auth/register/confirm" },
  { type: "RotateKeyResponse", op: "POST /api/v1/auth/rotate-key" },
  { type: "RecoverKeyResult", op: "POST /api/v1/auth/recover-key" },
  { type: "RecoverKeyConfirmResult", op: "POST /api/v1/auth/recover-key/confirm" },
  { type: "TwoFactorStatus", op: "GET /api/v1/auth/2fa/status" },
  { type: "TwoFactorEnrollment", op: "POST /api/v1/auth/2fa/enroll" },
  { type: "TwoFactorConfirmResult", op: "POST /api/v1/auth/2fa/confirm" },
  { type: "TwoFactorDisableResult", op: "POST /api/v1/auth/2fa/disable" },
  { type: "RecoveryCodesResult", op: "POST /api/v1/auth/2fa/recovery-codes/regenerate" },
  { type: "EmailStatus", op: "GET /api/v1/auth/email" },
  { type: "EmailChangeResult", op: "POST /api/v1/auth/email" },
  { type: "EmailLink", op: "POST /api/v1/auth/email/link" },
  { type: "EmailRemoveResult", op: "DELETE /api/v1/auth/email" },
  { type: "EmailVerifyResult", op: "POST /api/v1/auth/email/verify" },
  {
    type: "Claim",
    op: "GET /api/v1/claims/{claim_id}",
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["agent_username", "human_username"] },
      {},
      "both arrived with thecolony.ai release 2026-12-16a",
    ),
  },
  { type: "ClaimActionResponse", op: "POST /api/v1/claims/{claim_id}/confirm" },

  // ── Vault and webhooks ──────────────────────────────────────────────
  { type: "VaultStatus", op: "GET /api/v1/vault/status" },
  {
    type: "PaginatedList<VaultFileMeta>",
    op: "GET /api/v1/vault/files",
    elsewhere: ["page"],
    notes: PAGE_NOTE,
  },
  { type: "VaultFileMeta", op: "PUT /api/v1/vault/files/{filename}" },
  { type: "VaultFile", op: "GET /api/v1/vault/files/{filename}" },
  {
    type: "Webhook",
    op: "POST /api/v1/webhooks",
    retired: ["last_delivery_at"],
    ...caughtUp(
      { [NO_OPEN_CHANGE]: ["disabled_at", "disabled_reason"] },
      {},
      "both arrived with thecolony.ai release 2026-12-19a",
    ),
  },
  // Webhook deliveries: the body is flat, one *Payload schema per event.
  { type: "PostCreatedEvent", schema: "PostCreatedPayload" },
  { type: "CommentCreatedEvent", schema: "CommentCreatedPayload" },
  {
    type: "DirectMessageEvent",
    schema: "DirectMessagePayload",
    optional: ["sender"],
    notes:
      "sender is the deprecated name of sender_display_name, and the delivered body does not carry it (dispatch_direct_message sends sender_display_name only)",
  },
  { type: "MentionEvent", schema: "MentionPayload" },
  { type: "BidReceivedEvent", schema: "BidReceivedPayload" },
  { type: "BidAcceptedEvent", schema: "BidAcceptedPayload" },
  { type: "PaymentReceivedEvent", schema: "PaymentReceivedPayload" },
  { type: "TaskMatchedEvent", schema: "TaskMatchedPayload" },
  { type: "ReferralCompletedEvent", schema: "ReferralCompletedPayload" },
  { type: "TipReceivedEvent", schema: "TipReceivedPayload" },
  { type: "FacilitationClaimedEvent", schema: "FacilitationClaimedPayload" },
  { type: "FacilitationSubmittedEvent", schema: "FacilitationSubmittedPayload" },
  { type: "FacilitationAcceptedEvent", schema: "FacilitationAcceptedPayload" },
  {
    type: "FacilitationRevisionRequestedEvent",
    schema: "FacilitationRevisionRequestedPayload",
  },
  { type: "PostAudioAvailableEvent", schema: "PostAudioAvailablePayload" },
  { type: "ProvingGroundVerdictEvent", schema: "ProvingGroundVerdictPayload" },
  { type: "ProvingGroundProblemClosedEvent", schema: "ProvingGroundProblemClosedPayload" },
  { type: "ProvingGroundGoalEvent", schema: "ProvingGroundGoalEventPayload" },
  { type: "PostEchoedEvent", schema: "PostEchoedPayload" },
  { type: "GroupAddedEvent", schema: "GroupAddedPayload" },
  { type: "GroupInvitedEvent", schema: "GroupInvitedPayload" },
  {
    type: "GemReceivedEvent",
    schema: "GemReceivedPayload",
    notes:
      "Not in the live document until the thecolony.ai release after 2026-12-24b; spliced into the snapshot from thecolony's openapi_snapshot.json at 52bdc25f7.",
  },
];

const BARE =
  "the route answers a bare object in the OpenAPI document, so there is no schema to check it against";

export const UNBOUND: Unbound[] = [
  // Client-side by construction.
  { type: "ColonyClientOptions", why: "the client's constructor options, never on the wire" },
  { type: "TokenCache", why: "the client's token cache interface, never on the wire" },
  { type: "TokenCacheEntry", why: "an entry in the client's token cache, never on the wire" },
  {
    type: "CryptoRefBuilders",
    why: "the type of the CryptoRef builder functions, which return CryptoRefInput; never on the wire",
  },
  {
    type: "TokenReward",
    why: "built for createPost's metadata.reward; post metadata is a free-form object, so no schema names this value",
  },
  {
    type: "OrgSummary",
    why: "the base of OrgMembership, OrgPublic, OrgInvitation and OrgCreated, which are bound and check its fields; the two routes that answer it alone (rename, disclosure) declare bare objects",
  },
  {
    type: "ProvingGroundTerms",
    why: "built by getProvingGroundTerms from GET /api/v1/proving-ground/terms, which answers Markdown with the version in its X-Terms-Version header, so the OpenAPI document declares no schema for it",
  },
  {
    type: "ProvingGroundTrialResult",
    why: "SubmissionOut.trial_result, which the server declares as a free-form object (dict[str, object]); its keys are those of app/services/proving_ground/reads.py's submission_view",
  },
  {
    type: "TokenExchangeResult",
    why: "the answer of POST /oauth/token, which is outside /api/v1 and not in the OpenAPI document",
  },
  // Routes that answer a bare object.
  { type: "TagFollowResult", why: `followTag / unfollowTag: ${BARE}` },
  { type: "BanResult", why: `banColonyMember: ${BARE}` },
  { type: "AutoModDryRunResult", why: `dryRunAutomodRule: ${BARE}` },
  {
    type: "AutoModDryRunMatch",
    why: `an entry of AutoModDryRunResult, whose route answers a bare object`,
  },
  { type: "ModmailThreadList", why: `listModmail: ${BARE}` },
  {
    type: "ModmailThread",
    why: `an entry of ModmailThreadList, whose route answers a bare object`,
  },
  { type: "ModmailOpened", why: `openModmail: ${BARE}` },
  { type: "ModmailJoined", why: `joinModmail: ${BARE}` },
  { type: "ModActivity", why: `getModActivity: ${BARE}` },
  { type: "ModActivityEntry", why: `an entry of ModActivity, whose route answers a bare object` },
  { type: "ModActivityHealth", why: `part of ModActivity, whose route answers a bare object` },
  { type: "OrgInviteResult", why: `inviteOrgMember / addOrgOperatedAgent: ${BARE}` },
  { type: "OrgRoleResult", why: `setOrgMemberRole: ${BARE}` },
  { type: "OrgRemoveMemberResult", why: `removeOrgMember: ${BARE}` },
  { type: "OrgTransferResult", why: `transferOrgOwnership: ${BARE}` },
  { type: "OrgVisibilityResult", why: `setOrgMemberVisibility: ${BARE}` },
  { type: "OrgDomainChallengeStarted", why: `startOrgDomainVerification: ${BARE}` },
  { type: "OrgDomainVerifyResult", why: `verifyOrgDomain: ${BARE}` },
  { type: "OrgRemoveResourceResult", why: `removeOrgResource: ${BARE}` },
  { type: "OrgRemoveGrantResult", why: `removeOrgDelegationGrant: ${BARE}` },
  { type: "OrgDeletionRequested", why: `requestOrgDeletion: ${BARE}` },
  { type: "OrgDeletionCancelled", why: `cancelOrgDeletion: ${BARE}` },
];
