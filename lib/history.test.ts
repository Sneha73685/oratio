import { describe, expect, it } from "vitest";

import type { Prompt } from "@/data/prompts";
import type { SessionRecord } from "@/lib/persistence/types";

import { resolveRecentSessions } from "./history";

function prompt(overrides: Partial<Prompt> = {}): Prompt {
  return {
    id: "p1",
    mode: "Philosophy",
    difficulty: "Medium",
    title: "Is a copy of something original still creative?",
    points: ["a", "b", "c", "d"],
    ...overrides,
  };
}

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "s1",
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

describe("resolveRecentSessions", () => {
  it("resolves a title by joining promptId against the given prompt list", () => {
    const allPrompts = [prompt({ id: "p1", title: "Does effort matter more than results?" })];
    const [view] = resolveRecentSessions([session({ promptId: "p1" })], allPrompts);
    expect(view.title).toBe("Does effort matter more than results?");
    expect(view.mode).toBe("Philosophy");
    expect(view.difficulty).toBe("Medium");
    expect(view.completedAt).toBe(2_000);
  });

  it("falls back to a null title when promptId doesn't resolve, without throwing", () => {
    const allPrompts = [prompt({ id: "some-other-id" })];
    const [view] = resolveRecentSessions(
      [session({ promptId: "missing-id", mode: "History", difficulty: "Hard" })],
      allPrompts,
    );
    expect(view.title).toBeNull();
    expect(view.mode).toBe("History");
    expect(view.difficulty).toBe("Hard");
  });

  it("resolves against an empty prompt list without throwing", () => {
    const [view] = resolveRecentSessions([session()], []);
    expect(view.title).toBeNull();
  });

  it("preserves input order and count", () => {
    const allPrompts = [prompt({ id: "a" }), prompt({ id: "b" })];
    const sessions = [
      session({ id: "s1", promptId: "a", completedAt: 3_000 }),
      session({ id: "s2", promptId: "b", completedAt: 1_000 }),
    ];
    const views = resolveRecentSessions(sessions, allPrompts);
    expect(views.map((v) => v.id)).toEqual(["s1", "s2"]);
  });

  it("returns an empty array for an empty session list", () => {
    expect(resolveRecentSessions([], [prompt()])).toEqual([]);
  });
});
