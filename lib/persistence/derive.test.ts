import { describe, expect, it } from "vitest";

import { DOMAINS } from "@/lib/constants";

import {
  getDifficultyDistribution,
  getDomainCoverage,
  getMostPracticedDomain,
  getRecentSessions,
  getTotalSessions,
  getTotalSpeakingSeconds,
  getUniquePromptsCompleted,
  getUnexploredDomains,
  hasCompletedDomain,
  hasSeenPrompt,
} from "./derive";
import { markPromptSeen } from "./seenPrompts";
import { createDefaultState } from "./schema";
import type { PersistenceState, SessionRecord } from "./types";

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: `id-${Math.random()}`,
    promptId: "p1",
    mode: "Philosophy",
    difficulty: "Medium",
    prepSeconds: 60,
    speakSeconds: 120,
    startedAt: 1_000,
    completedAt: 2_000,
    ...overrides,
  };
}

function stateWith(sessions: SessionRecord[]): PersistenceState {
  return { ...createDefaultState(), sessions };
}

describe("derived metrics — empty state", () => {
  const empty = createDefaultState();

  it("reports zeroes and empty collections, never NaN/undefined", () => {
    expect(getTotalSessions(empty)).toBe(0);
    expect(getTotalSpeakingSeconds(empty)).toBe(0);
    expect(getUniquePromptsCompleted(empty)).toBe(0);
    expect(getDomainCoverage(empty)).toEqual({
      exploredCount: 0,
      totalDomains: 12,
      exploredDomains: [],
    });
    expect(getDifficultyDistribution(empty)).toEqual({ Easy: 0, Medium: 0, Hard: 0 });
    expect(getRecentSessions(empty)).toEqual([]);
    expect(hasCompletedDomain(empty, "Philosophy")).toBe(false);
    expect(hasSeenPrompt(empty, "Philosophy", "Medium", "p1")).toBe(false);
    expect(getUnexploredDomains(empty)).toEqual(DOMAINS);
  });
});

describe("getUnexploredDomains", () => {
  it("excludes only domains with at least one completed session", () => {
    const state = stateWith([session({ mode: "Philosophy" }), session({ mode: "History" })]);
    const unexplored = getUnexploredDomains(state);
    expect(unexplored).not.toContain("Philosophy");
    expect(unexplored).not.toContain("History");
    expect(unexplored).toHaveLength(10);
  });

  it("preserves the canonical DOMAINS ordering", () => {
    const state = stateWith([session({ mode: "Future & Speculation" })]);
    const unexplored = getUnexploredDomains(state);
    const expected = DOMAINS.filter((d) => d !== "Future & Speculation");
    expect(unexplored).toEqual(expected);
  });

  it("returns an empty array once every domain has been explored", () => {
    const state = stateWith(DOMAINS.map((mode) => session({ mode })));
    expect(getUnexploredDomains(state)).toEqual([]);
  });
});

describe("getTotalSessions / getTotalSpeakingSeconds", () => {
  it("counts records and sums configured speaking seconds", () => {
    const state = stateWith([
      session({ speakSeconds: 60 }),
      session({ speakSeconds: 120 }),
      session({ speakSeconds: 90 }),
    ]);
    expect(getTotalSessions(state)).toBe(3);
    expect(getTotalSpeakingSeconds(state)).toBe(270);
  });
});

describe("getUniquePromptsCompleted", () => {
  it("counts distinct promptIds, not total completions", () => {
    const state = stateWith([
      session({ promptId: "p1" }),
      session({ promptId: "p1" }),
      session({ promptId: "p2" }),
    ]);
    expect(getTotalSessions(state)).toBe(3);
    expect(getUniquePromptsCompleted(state)).toBe(2);
  });
});

describe("getDomainCoverage", () => {
  it("counts distinct domains practiced, out of the 12 active domains", () => {
    const state = stateWith([
      session({ mode: "Philosophy" }),
      session({ mode: "History" }),
      session({ mode: "Philosophy" }),
    ]);
    const coverage = getDomainCoverage(state);
    expect(coverage.exploredCount).toBe(2);
    expect(coverage.totalDomains).toBe(12);
    expect(coverage.exploredDomains.sort()).toEqual(["History", "Philosophy"]);
  });
});

describe("getDifficultyDistribution", () => {
  it("buckets completed sessions by difficulty", () => {
    const state = stateWith([
      session({ difficulty: "Easy" }),
      session({ difficulty: "Easy" }),
      session({ difficulty: "Hard" }),
    ]);
    expect(getDifficultyDistribution(state)).toEqual({ Easy: 2, Medium: 0, Hard: 1 });
  });
});

describe("getRecentSessions", () => {
  it("returns most-recently-completed sessions first, capped at `limit`", () => {
    const state = stateWith([
      session({ promptId: "oldest", completedAt: 100 }),
      session({ promptId: "newest", completedAt: 300 }),
      session({ promptId: "middle", completedAt: 200 }),
    ]);
    expect(getRecentSessions(state, 2).map((s) => s.promptId)).toEqual(["newest", "middle"]);
  });
});

describe("hasCompletedDomain", () => {
  it("is true only for a domain with at least one completed session", () => {
    const state = stateWith([session({ mode: "Philosophy" })]);
    expect(hasCompletedDomain(state, "Philosophy")).toBe(true);
    expect(hasCompletedDomain(state, "History")).toBe(false);
  });
});

describe("getMostPracticedDomain", () => {
  it("returns null for empty history — a domain tied at zero isn't meaningful", () => {
    expect(getMostPracticedDomain(createDefaultState())).toBeNull();
  });

  it("returns the only practiced domain when just one has sessions", () => {
    const state = stateWith([session({ mode: "Philosophy" }), session({ mode: "Philosophy" })]);
    expect(getMostPracticedDomain(state)).toBe("Philosophy");
  });

  it("returns the domain with the strict most sessions among several", () => {
    const state = stateWith([
      session({ mode: "Philosophy" }),
      ...Array.from({ length: 4 }, () => session({ mode: "History" })),
      session({ mode: "Society & Culture" }),
    ]);
    expect(getMostPracticedDomain(state)).toBe("History");
  });

  it("returns null on a two-way tie for the max, rather than picking a canonical-order winner", () => {
    // Philosophy precedes History in DOMAINS (see lib/constants.ts), but a
    // tie must never resolve to a "winner" here — that would assert a
    // distinction the data doesn't actually support (see live QA finding:
    // four sessions across four different domains must never render
    // "Most practiced · <any one of them>").
    const state = stateWith([
      session({ mode: "History" }),
      session({ mode: "History" }),
      session({ mode: "Philosophy" }),
      session({ mode: "Philosophy" }),
    ]);
    expect(DOMAINS.indexOf("Philosophy")).toBeLessThan(DOMAINS.indexOf("History"));
    expect(getMostPracticedDomain(state)).toBeNull();
  });

  it("returns null on a three-way tie at 1 session each (the exact live-QA scenario, generalized)", () => {
    const state = stateWith([
      session({ mode: "Philosophy" }),
      session({ mode: "History" }),
      session({ mode: "Society & Culture" }),
    ]);
    expect(getMostPracticedDomain(state)).toBeNull();
  });

  it("still returns a unique leader when one domain strictly exceeds a tie among the others", () => {
    // Philosophy 4, History 2, Science & Technology 1 -> Philosophy.
    const state = stateWith([
      ...Array.from({ length: 4 }, () => session({ mode: "Philosophy" })),
      session({ mode: "History" }),
      session({ mode: "History" }),
      session({ mode: "Science & Technology" }),
    ]);
    expect(getMostPracticedDomain(state)).toBe("Philosophy");
  });
});

describe("hasSeenPrompt", () => {
  it("reflects seenPrompts, independent of session history", () => {
    let state = createDefaultState();
    state = markPromptSeen(state, "Philosophy", "Medium", "p1", 1_000);
    expect(hasSeenPrompt(state, "Philosophy", "Medium", "p1")).toBe(true);
    expect(hasSeenPrompt(state, "Philosophy", "Medium", "p2")).toBe(false);
    // never turned into a completed session, yet still correctly reported as seen
    expect(state.sessions).toEqual([]);
  });
});
