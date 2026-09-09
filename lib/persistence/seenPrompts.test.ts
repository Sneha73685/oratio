import { describe, expect, it } from "vitest";

import type { Mode } from "@/data/prompts";

import {
  bucketKey,
  getAllSeenPromptIds,
  getSeenPromptIds,
  markPromptSeen,
  MAX_SEEN_PER_BUCKET,
  pruneSeenEntries,
} from "./seenPrompts";
import { createDefaultState } from "./schema";

describe("bucketKey", () => {
  it("joins mode and difficulty with a colon", () => {
    expect(bucketKey("Philosophy", "Hard")).toBe("Philosophy:Hard");
  });
});

describe("markPromptSeen / getSeenPromptIds", () => {
  it("records a prompt under the correct mode:difficulty bucket", () => {
    let state = createDefaultState();
    state = markPromptSeen(state, "Philosophy", "Medium", "philosophy-medium-001", 1_000);
    expect(getSeenPromptIds(state, "Philosophy", "Medium")).toEqual(["philosophy-medium-001"]);
    expect(getSeenPromptIds(state, "Philosophy", "Hard")).toEqual([]);
    expect(getSeenPromptIds(state, "History", "Medium")).toEqual([]);
  });

  it("keeps buckets for different domains/difficulties independent", () => {
    let state = createDefaultState();
    state = markPromptSeen(state, "Philosophy", "Medium", "p1", 1_000);
    state = markPromptSeen(state, "History", "Medium", "h1", 1_000);
    state = markPromptSeen(state, "Philosophy", "Hard", "p2", 1_000);

    expect(getSeenPromptIds(state, "Philosophy", "Medium")).toEqual(["p1"]);
    expect(getSeenPromptIds(state, "History", "Medium")).toEqual(["h1"]);
    expect(getSeenPromptIds(state, "Philosophy", "Hard")).toEqual(["p2"]);
  });

  it("re-marking the same id updates recency instead of duplicating it", () => {
    let state = createDefaultState();
    state = markPromptSeen(state, "Philosophy", "Medium", "p1", 1_000);
    state = markPromptSeen(state, "Philosophy", "Medium", "p2", 2_000);
    state = markPromptSeen(state, "Philosophy", "Medium", "p1", 3_000);

    const bucket = state.seenPrompts["Philosophy:Medium"];
    expect(bucket).toHaveLength(2);
    expect(bucket.find((e) => e.id === "p1")?.seenAt).toBe(3_000);
  });

  it("never creates a bucket keyed by the Random meta-option — Random prompts are stored under their real domain", () => {
    const state = createDefaultState();
    // markPromptSeen's `mode` parameter is typed as Mode (not Mode | "Random"),
    // so this cast simulates a caller bypassing that compile-time guarantee —
    // proving the schema-level defense still holds even then.
    const bypassed = markPromptSeen(state, "Random" as Mode, "Medium", "p1", 1_000);
    expect(bypassed.seenPrompts).toEqual({});
    expect(Object.keys(bypassed.seenPrompts).some((key) => key.startsWith("Random:"))).toBe(false);
  });
});

describe("getAllSeenPromptIds", () => {
  it("is empty for a fresh state", () => {
    expect(getAllSeenPromptIds(createDefaultState())).toEqual([]);
  });

  it("flattens every bucket into one list, for seeding an in-memory repeat-avoidance set", () => {
    let state = createDefaultState();
    state = markPromptSeen(state, "Philosophy", "Medium", "p1", 1_000);
    state = markPromptSeen(state, "History", "Easy", "h1", 1_000);
    state = markPromptSeen(state, "Philosophy", "Hard", "p2", 1_000);

    expect(getAllSeenPromptIds(state).sort()).toEqual(["h1", "p1", "p2"]);
  });
});

describe("pruneSeenEntries", () => {
  it("keeps the newest `limit` entries, dropping the oldest first", () => {
    const entries = [
      { id: "old", seenAt: 100 },
      { id: "mid", seenAt: 200 },
      { id: "new", seenAt: 300 },
    ];
    expect(pruneSeenEntries(entries, 2).map((e) => e.id)).toEqual(["new", "mid"]);
  });

  it("caps a single bucket at MAX_SEEN_PER_BUCKET end to end through markPromptSeen", () => {
    let state = createDefaultState();
    for (let i = 0; i < MAX_SEEN_PER_BUCKET + 10; i += 1) {
      state = markPromptSeen(state, "Philosophy", "Medium", `p${i}`, i);
    }
    const ids = getSeenPromptIds(state, "Philosophy", "Medium");
    expect(ids).toHaveLength(MAX_SEEN_PER_BUCKET);
    expect(ids).not.toContain("p0");
    expect(ids).toContain(`p${MAX_SEEN_PER_BUCKET + 9}`);
  });
});
