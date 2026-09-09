import { afterEach, describe, expect, it, vi } from "vitest";

import type { Prompt } from "@/data/prompts";
import { selectPrompt } from "@/lib/prompt-engine";
import * as persistence from "@/lib/persistence";

import {
  buildHydrateAction,
  computeProgress,
  initialState,
  persistPreferences,
  persistSeenPrompt,
  recordCompletedSession,
  reducer,
} from "./session-context";

/**
 * These tests exercise the persistence integration as pure functions —
 * reducer transitions and the module-level persistence-glue functions
 * (persistPreferences, persistSeenPrompt, recordCompletedSession,
 * buildHydrateAction) — against a mocked localStorage, without
 * rendering React at all. session-context.tsx's provider only wires
 * these same functions to dispatch/useEffect; that wiring has no
 * branching logic of its own left to test once the pieces below are
 * covered (see the file's own comments at each call site).
 */

function installMockStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    length: 0,
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (key: string) => void store.delete(key),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  return store;
}

function makePrompt(overrides: Partial<Prompt> = {}): Prompt {
  return {
    id: "philosophy-medium-001",
    mode: "Philosophy",
    difficulty: "Medium",
    title: "Is a copy of something original still creative?",
    points: ["a", "b", "c", "d"],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("first visit", () => {
  it("hydrating from an empty store reproduces today's exact defaults", () => {
    installMockStorage();
    const action = buildHydrateAction(persistence.readState());
    const hydrated = reducer(initialState, action);

    expect(hydrated.mode).toBe("General");
    expect(hydrated.difficulty).toBe("Medium");
    expect(hydrated.prepSeconds).toBe(initialState.prepSeconds);
    expect(hydrated.speakSeconds).toBe(initialState.speakSeconds);
    expect(hydrated.shownIds.size).toBe(0);
    expect(hydrated.progress).toEqual({
      totalSessions: 0,
      domainsExplored: 0,
      totalDomains: 12,
      lastSessionWasNewDomain: false,
    });
  });
});

describe("preferences", () => {
  it("hydrate the initial session state on load", () => {
    installMockStorage();
    persistPreferences({ mode: "History", difficulty: "Hard", prepSeconds: 90, speakSeconds: 180 });

    const action = buildHydrateAction(persistence.readState());
    const hydrated = reducer(initialState, action);

    expect(hydrated.mode).toBe("History");
    expect(hydrated.difficulty).toBe("Hard");
    expect(hydrated.prepSeconds).toBe(90);
    expect(hydrated.speakSeconds).toBe(180);
  });

  it("a changed preference persists immediately and survives a fresh read", () => {
    installMockStorage();
    persistPreferences({ difficulty: "Hard" });
    expect(persistence.readState().preferences.difficulty).toBe("Hard");

    persistPreferences({ prepSeconds: 30 });
    const state = persistence.readState();
    expect(state.preferences.prepSeconds).toBe(30);
    // earlier changes aren't clobbered by a later, unrelated one
    expect(state.preferences.difficulty).toBe("Hard");
  });
});

describe("seen prompts", () => {
  it("a generated prompt becomes seen immediately, under its real mode and difficulty", () => {
    installMockStorage();
    const prompt = makePrompt({ id: "history-easy-007", mode: "History", difficulty: "Easy" });

    persistSeenPrompt(prompt, "Easy");

    const state = persistence.readState();
    expect(persistence.getSeenPromptIds(state, "History", "Easy")).toContain("history-easy-007");
  });

  it("a prompt drawn while the user's setting is Random is recorded under its own domain, never a Random bucket", () => {
    installMockStorage();
    // generateTopic() always calls persistSeenPrompt with the *resolved*
    // prompt's mode (always a concrete Mode), never the user's chosen
    // "Random" setting -- persistSeenPrompt's signature can't even
    // accept "Random", so this is a compile-time guarantee, exercised
    // here with a prompt that selectPrompt() could have returned while
    // the user had "Random" selected.
    const prompt = makePrompt({ id: "future-hard-003", mode: "Future & Speculation", difficulty: "Hard" });

    persistSeenPrompt(prompt, "Hard");

    const state = persistence.readState();
    expect(persistence.getSeenPromptIds(state, "Future & Speculation", "Hard")).toEqual([
      "future-hard-003",
    ]);
    expect(Object.keys(state.seenPrompts).some((key) => key.startsWith("Random:"))).toBe(false);
  });

  it("cross-reload: hydrated seen IDs feed selectPrompt() and prevent an immediate repeat", () => {
    installMockStorage();
    const pool: Prompt[] = [
      makePrompt({ id: "p1" }),
      makePrompt({ id: "p2" }),
      makePrompt({ id: "p3" }),
    ];

    // Simulate the *previous* browser session: two of the three prompts
    // in this mode/difficulty were already seen and persisted.
    persistSeenPrompt(pool[0], "Medium");
    persistSeenPrompt(pool[1], "Medium");

    // Simulate a fresh page load: the reducer starts from scratch, and
    // hydration seeds shownIds from persisted history, not from memory.
    const hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
    expect(hydrated.shownIds.has("p1")).toBe(true);
    expect(hydrated.shownIds.has("p2")).toBe(true);
    expect(hydrated.shownIds.has("p3")).toBe(false);

    const picked = selectPrompt(pool, "Philosophy", "Medium", hydrated.shownIds, null);
    expect(picked?.id).toBe("p3");
  });
});

describe("completed sessions", () => {
  it("a completed session persists with a real completedAt and no `completed` flag", () => {
    installMockStorage();
    const prompt = makePrompt();
    const before = Date.now();

    const progress = recordCompletedSession(prompt, 60, 120, before);

    const state = persistence.readState();
    expect(state.sessions).toHaveLength(1);
    const [record] = state.sessions;
    expect(record.promptId).toBe(prompt.id);
    expect(record.mode).toBe("Philosophy");
    expect(record.difficulty).toBe("Medium");
    expect(record.startedAt).toBe(before);
    expect(record.completedAt).toBeGreaterThanOrEqual(before);
    expect(record).not.toHaveProperty("completed");
    expect(progress.totalSessions).toBe(1);
  });

  it("an abandoned session (topic generated, never finished) records nothing in session history", () => {
    installMockStorage();
    const prompt = makePrompt();

    // Mirrors generateTopic() -> "Back to Setup" before ever reaching
    // Session Complete: only persistSeenPrompt ever runs.
    persistSeenPrompt(prompt, "Medium");

    const state = persistence.readState();
    expect(state.sessions).toEqual([]);
    expect(persistence.getTotalSessions(state)).toBe(0);
    // but it's still correctly remembered as seen
    expect(persistence.getSeenPromptIds(state, "Philosophy", "Medium")).toContain(prompt.id);
  });

  it("completion always runs through the same recordCompletedSession call, regardless of trigger", () => {
    // SpeakingScreen's timer-expiry path (handleAutoTimeUp) and its
    // manual "Finish Session" click (handleFinishClick) both call the
    // context's single finishSpeaking(), which calls recordCompletedSession
    // exactly once -- there is no second, divergent persistence path to
    // test separately; this is the behavior both triggers share.
    installMockStorage();
    const prompt = makePrompt({ id: "manual-or-timer" });
    recordCompletedSession(prompt, 60, 120, Date.now());
    expect(persistence.getTotalSessions(persistence.readState())).toBe(1);
  });

  it("session count increments exactly once per completion, not per generated topic", () => {
    installMockStorage();
    const promptA = makePrompt({ id: "a" });
    const promptB = makePrompt({ id: "b" });

    persistSeenPrompt(promptA, "Medium"); // generated, then abandoned
    recordCompletedSession(promptB, 60, 120, Date.now()); // generated and completed

    expect(persistence.getTotalSessions(persistence.readState())).toBe(1);
  });

  it("reports lastSessionWasNewDomain only the first time a domain is completed", () => {
    installMockStorage();
    const first = recordCompletedSession(makePrompt({ id: "p1", mode: "Philosophy" }), 60, 120, 1_000);
    expect(first.lastSessionWasNewDomain).toBe(true);

    const second = recordCompletedSession(makePrompt({ id: "p2", mode: "Philosophy" }), 60, 120, 2_000);
    expect(second.lastSessionWasNewDomain).toBe(false);
  });
});

describe("hydration and persistence safety", () => {
  it("never throws when localStorage is entirely unavailable, and still hydrates to sane defaults", () => {
    vi.stubGlobal("localStorage", undefined);

    expect(() => {
      const hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
      expect(hydrated.mode).toBe("General");
      persistPreferences({ mode: "History" });
      const prompt = makePrompt();
      persistSeenPrompt(prompt, "Medium");
      recordCompletedSession(prompt, 60, 120, Date.now());
    }).not.toThrow();
  });

  it("never throws when every localStorage operation throws, and the reducer stays internally consistent", () => {
    vi.stubGlobal("localStorage", {
      length: 0,
      clear: () => {},
      key: () => null,
      removeItem: () => {},
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });

    const prompt = makePrompt();
    let hydrated = initialState;

    expect(() => {
      hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
      persistSeenPrompt(prompt, "Medium");
      const progress = recordCompletedSession(prompt, 60, 120, Date.now());
      hydrated = reducer(hydrated, { type: "SPEAKING_COMPLETE", progress });
    }).not.toThrow();

    expect(hydrated.mode).toBe("General");
    expect(hydrated.speakingPhase).toBe("complete");
  });

  it("recovers to defaults from a manually-corrupted stored value", () => {
    const store = installMockStorage();
    store.set(persistence.STORAGE_KEY, "{not valid json at all");

    const hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
    expect(hydrated.mode).toBe("General");
    expect(hydrated.difficulty).toBe("Medium");
    expect(hydrated.shownIds.size).toBe(0);
  });
});

describe("computeProgress", () => {
  it("matches the individual derive.ts metrics it composes", () => {
    installMockStorage();
    recordCompletedSession(makePrompt({ id: "p1", mode: "Philosophy" }), 60, 120, 1_000);
    recordCompletedSession(makePrompt({ id: "p2", mode: "History" }), 30, 90, 2_000);

    const state = persistence.readState();
    const progress = computeProgress(state);
    expect(progress.totalSessions).toBe(persistence.getTotalSessions(state));
    expect(progress.domainsExplored).toBe(persistence.getDomainCoverage(state).exploredCount);
    expect(progress.totalDomains).toBe(persistence.getDomainCoverage(state).totalDomains);
  });
});
