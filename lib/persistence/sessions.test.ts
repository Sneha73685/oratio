import { describe, expect, it } from "vitest";

import type { SessionRecord } from "./types";
import { addCompletedSession, clearSessions, getSessions, MAX_SESSIONS, pruneSessions } from "./sessions";
import { createDefaultState } from "./schema";

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "fixed-id",
    promptId: "philosophy-medium-001",
    mode: "Philosophy",
    difficulty: "Medium",
    prepSeconds: 60,
    speakSeconds: 120,
    startedAt: 1_000,
    completedAt: 2_000,
    ...overrides,
  };
}

describe("getSessions", () => {
  it("reads the sessions array straight off the state", () => {
    const state = { ...createDefaultState(), sessions: [makeSession()] };
    expect(getSessions(state)).toEqual(state.sessions);
  });
});

describe("addCompletedSession", () => {
  it("appends a fully-formed SessionRecord with completedAt always a real timestamp", () => {
    const state = createDefaultState();
    const before = Date.now();
    const result = addCompletedSession(state, {
      promptId: "philosophy-medium-001",
      mode: "Philosophy",
      difficulty: "Medium",
      prepSeconds: 60,
      speakSeconds: 120,
      startedAt: before,
    });
    const after = Date.now();

    expect(result.sessions).toHaveLength(1);
    const [record] = result.sessions;
    expect(record.promptId).toBe("philosophy-medium-001");
    expect(record.mode).toBe("Philosophy");
    expect(record.difficulty).toBe("Medium");
    expect(typeof record.id).toBe("string");
    expect(record.id.length).toBeGreaterThan(0);
    expect(record.completedAt).toBeGreaterThanOrEqual(before);
    expect(record.completedAt).toBeLessThanOrEqual(after);
    // no `completed` flag exists on the type at all — presence in the array is completion
    expect(record).not.toHaveProperty("completed");
  });

  it("accepts an explicit completedAt for deterministic recording", () => {
    const result = addCompletedSession(createDefaultState(), {
      promptId: "p1",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: 30,
      speakSeconds: 60,
      startedAt: 1_000,
      completedAt: 5_000,
    });
    expect(result.sessions[0].completedAt).toBe(5_000);
  });

  it("generates a unique id per call", () => {
    let state = createDefaultState();
    state = addCompletedSession(state, {
      promptId: "p1",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: 30,
      speakSeconds: 60,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    state = addCompletedSession(state, {
      promptId: "p2",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: 30,
      speakSeconds: 60,
      startedAt: 3_000,
      completedAt: 4_000,
    });
    const ids = state.sessions.map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("orders sessions newest-first", () => {
    let state = createDefaultState();
    state = addCompletedSession(state, {
      promptId: "older",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: 30,
      speakSeconds: 60,
      startedAt: 1_000,
      completedAt: 1_000,
    });
    state = addCompletedSession(state, {
      promptId: "newer",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: 30,
      speakSeconds: 60,
      startedAt: 2_000,
      completedAt: 2_000,
    });
    expect(state.sessions.map((s) => s.promptId)).toEqual(["newer", "older"]);
  });

  it("is validated through the schema boundary and never adds an invalid record", () => {
    const result = addCompletedSession(createDefaultState(), {
      promptId: "p1",
      mode: "History",
      difficulty: "Easy",
      prepSeconds: -5, // out of PREP_BOUNDS
      speakSeconds: 60,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    expect(result.sessions).toEqual([]);
  });
});

describe("clearSessions", () => {
  it("empties the sessions array", () => {
    const state = { ...createDefaultState(), sessions: [makeSession(), makeSession({ id: "s2" })] };
    expect(clearSessions(state).sessions).toEqual([]);
  });

  it("preserves preferences and seenPrompts untouched", () => {
    const state = {
      ...createDefaultState(),
      sessions: [makeSession()],
      preferences: { mode: "History" as const, difficulty: "Hard" as const, prepSeconds: 90, speakSeconds: 180 },
      seenPrompts: { "History:Hard": [{ id: "history-hard-001", seenAt: 1_000 }] },
    };
    const result = clearSessions(state);
    expect(result.preferences).toEqual(state.preferences);
    expect(result.seenPrompts).toEqual(state.seenPrompts);
  });

  it("is a no-op on an already-empty session list", () => {
    expect(clearSessions(createDefaultState()).sessions).toEqual([]);
  });
});

describe("pruneSessions", () => {
  it("keeps the newest `limit` sessions regardless of input order", () => {
    const sessions = [
      makeSession({ id: "a", completedAt: 100 }),
      makeSession({ id: "b", completedAt: 300 }),
      makeSession({ id: "c", completedAt: 200 }),
    ];
    expect(pruneSessions(sessions, 2).map((s) => s.id)).toEqual(["b", "c"]);
  });

  it("defaults to MAX_SESSIONS", () => {
    const sessions = Array.from({ length: MAX_SESSIONS + 10 }, (_, i) =>
      makeSession({ id: `s${i}`, completedAt: i }),
    );
    expect(pruneSessions(sessions)).toHaveLength(MAX_SESSIONS);
  });

  it("enforces the 500-session cap end to end through addCompletedSession", () => {
    let state = createDefaultState();
    for (let i = 0; i < MAX_SESSIONS + 5; i += 1) {
      state = addCompletedSession(state, {
        promptId: `p${i}`,
        mode: "History",
        difficulty: "Easy",
        prepSeconds: 30,
        speakSeconds: 60,
        startedAt: i,
        completedAt: i,
      });
    }
    expect(state.sessions).toHaveLength(MAX_SESSIONS);
    // the 5 oldest (completedAt 0..4) should have been pruned away
    expect(state.sessions.some((s) => s.promptId === "p0")).toBe(false);
    expect(state.sessions.some((s) => s.promptId === `p${MAX_SESSIONS + 4}`)).toBe(true);
  });
});
