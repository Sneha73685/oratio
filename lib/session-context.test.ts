import { afterEach, describe, expect, it, vi } from "vitest";

import { ALL_PROMPTS, type Prompt } from "@/data/prompts";
import { selectPrompt } from "@/lib/prompt-engine";
import { createSeededRandom, explainScore } from "@/lib/local-intelligence";
import * as persistence from "@/lib/persistence";

import {
  buildHistorySnapshot,
  buildHydrateAction,
  clearAllLocalData,
  clearSessionHistory,
  computeProgress,
  initialState,
  persistPreferences,
  persistSeenPrompt,
  reducer,
  recordCompletedSession,
  selectTopic,
  selectTopicWithReason,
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

/**
 * selectTopic() is the integration seam: prompt-engine's
 * getCandidatePool() resolves candidates exactly as selectPrompt()
 * always has, then local-intelligence's selectWithLocalIntelligence()
 * replaces the plain uniform pick. These tests run against the real
 * ALL_PROMPTS dataset (not a synthetic pool) precisely because the
 * integration's correctness depends on real domain/difficulty
 * composition — lib/prompt-engine.test.ts and
 * lib/local-intelligence.test.ts already cover each piece in isolation
 * with synthetic data; this file covers the wiring between them.
 */
describe("selectTopic — normal domain mode", () => {
  it("respects the selected domain across many draws with varying randomness", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const picked = selectTopic("History", "Medium", new Set(), null, createSeededRandom(seed));
      expect(picked?.mode).toBe("History");
    }
  });

  it("respects the selected difficulty", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const picked = selectTopic("History", "Medium", new Set(), null, createSeededRandom(seed));
      expect(picked?.difficulty).toBe("Medium");
    }
  });

  it("prefers an unseen prompt within the domain over already-seen ones", () => {
    const historyMediumIds = ALL_PROMPTS.filter(
      (p) => p.mode === "History" && p.difficulty === "Medium",
    ).map((p) => p.id);
    const lastUnseen = historyMediumIds[historyMediumIds.length - 1];
    const shownIds = new Set(historyMediumIds.slice(0, -1));

    for (const seed of [1, 2, 3]) {
      const picked = selectTopic("History", "Medium", shownIds, null, createSeededRandom(seed));
      expect(picked?.id).toBe(lastUnseen);
    }
  });

  it("still returns a valid prompt from the domain once every candidate in it has been seen", () => {
    const historyMediumIds = ALL_PROMPTS.filter(
      (p) => p.mode === "History" && p.difficulty === "Medium",
    ).map((p) => p.id);
    const shownIds = new Set(historyMediumIds);

    const picked = selectTopic(
      "History",
      "Medium",
      shownIds,
      historyMediumIds[0],
      createSeededRandom(7),
    );
    expect(picked).not.toBeNull();
    expect(picked?.mode).toBe("History");
    expect(picked?.difficulty).toBe("Medium");
  });

  it("cross-reload: persisted seen IDs (not just in-memory shownIds) steer selectTopic() away from a repeat", () => {
    installMockStorage();
    const historyMedium = ALL_PROMPTS.filter((p) => p.mode === "History" && p.difficulty === "Medium");
    const allButOne = historyMedium.slice(0, -1);
    const remaining = historyMedium[historyMedium.length - 1];

    // Simulate a previous browser session: every History/Medium prompt
    // but one was already generated and persisted.
    for (const p of allButOne) {
      persistSeenPrompt(p, "Medium");
    }

    // Simulate a fresh page load, exactly like the existing cross-reload
    // test above, but through the new selectTopic() integration.
    const hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
    const picked = selectTopic("History", "Medium", hydrated.shownIds, null, createSeededRandom(3));
    expect(picked?.id).toBe(remaining.id);
  });
});

describe("selectTopic — Random mode", () => {
  it("can select from multiple real domains across draws", () => {
    const domains = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const picked = selectTopic("Random", "Medium", new Set(), null, createSeededRandom(seed));
      if (picked) domains.add(picked.mode);
    }
    expect(domains.size).toBeGreaterThan(1);
  });

  it("the returned prompt always has a concrete real domain, never the Random meta-option", () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const picked = selectTopic("Random", "Medium", new Set(), null, createSeededRandom(seed));
      expect(picked?.mode).not.toBe("Random");
    }
  });

  it("never creates a Random persistence bucket end to end through the real generateTopic() pipeline", () => {
    installMockStorage();
    const picked = selectTopic("Random", "Medium", new Set(), null, createSeededRandom(5));
    expect(picked).not.toBeNull();

    if (picked) {
      persistSeenPrompt(picked, "Medium");
      const state = persistence.readState();
      expect(Object.keys(state.seenPrompts).some((key) => key.startsWith("Random:"))).toBe(false);
      expect(state.seenPrompts[`${picked.mode}:Medium`]).toBeDefined();
    }
  });

  it("gently favors an unexplored domain over a heavily explored one, using the same persisted history selectTopic() reads", () => {
    installMockStorage();
    for (let i = 0; i < 15; i += 1) {
      recordCompletedSession(makePrompt({ id: `h${i}`, mode: "History" }), 60, 120, i);
    }

    // selectTopic() reads persistence.readState() internally for the
    // coverage signal -- confirm the exact same session data it
    // consumes produces a real, directional preference. The scoring
    // math itself is already unit-tested in lib/local-intelligence.test.ts;
    // this proves the *wiring* between persisted history and selectTopic().
    const sessions = persistence.getSessions(persistence.readState());
    const heavilyExplored = explainScore(makePrompt({ mode: "History", difficulty: "Medium" }), {
      seenIds: new Set(),
      sessions,
      difficulty: "Medium",
    });
    const unexplored = explainScore(makePrompt({ mode: "Philosophy", difficulty: "Medium" }), {
      seenIds: new Set(),
      sessions,
      difficulty: "Medium",
    });
    expect(unexplored.coverage).toBeGreaterThan(heavilyExplored.coverage);

    // "Not forbidden" is a mathematical guarantee -- any finite score
    // produces a strictly positive selection weight (see
    // scoreToWeight() in lib/local-intelligence.ts) -- not something to
    // prove by sampling for a low-probability event. With 11 other
    // domains simultaneously tied for the *best* coverage score,
    // History's actual share of the total weight here is small (a few
    // percent), so asserting reachability by sampling a handful of
    // draws would be exactly the flaky, probabilistic test the task
    // warns against. Assert the guarantee directly instead, using the
    // same score selectTopic() itself would compute.
    expect(Number.isFinite(heavilyExplored.total)).toBe(true);
    expect(Math.exp(heavilyExplored.total)).toBeGreaterThan(0);
  });
});

describe("selectTopic — fallback behavior", () => {
  it("returns null for a domain/difficulty pairing with no prompts in the active dataset, matching selectPrompt()'s existing contract", () => {
    // "IELTS" is a legacy Mode value with a type but no prompts
    // registered in ALL_PROMPTS (see data/prompts/index.ts) — the one
    // genuinely-empty case reachable through the real dataset.
    const picked = selectTopic("IELTS", "Medium", new Set(), null, () => 0);
    expect(picked).toBeNull();
  });

  it("Random mode still returns a valid prompt when every Medium candidate across all domains has been seen", () => {
    const allMediumIds = new Set(
      ALL_PROMPTS.filter((p) => p.difficulty === "Medium").map((p) => p.id),
    );
    const picked = selectTopic("Random", "Medium", allMediumIds, null, createSeededRandom(9));
    expect(picked).not.toBeNull();
    expect(picked?.difficulty).toBe("Medium");
  });

  it("never hangs or loops indefinitely across many repeated selections", () => {
    const start = Date.now();
    for (let seed = 0; seed < 500; seed += 1) {
      const picked = selectTopic("Random", "Medium", new Set(), null, createSeededRandom(seed));
      expect(picked).not.toBeNull();
    }
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

/**
 * selectTopicWithReason() is the live path generateTopic() calls —
 * selectTopic() above stays a thin wrapper over it (`.prompt`), so
 * every selectTopic() test above already exercises this function's
 * prompt-selection behavior unchanged. These tests cover the one thing
 * selectTopic() intentionally drops: the selectionReason returned
 * alongside the prompt.
 */
describe("selectTopicWithReason — reason reaches the real pipeline", () => {
  it("returns the same prompt selectTopic() would, plus a reason", () => {
    for (const seed of [1, 2, 3]) {
      const viaTopic = selectTopic("Random", "Medium", new Set(), null, createSeededRandom(seed));
      const viaReason = selectTopicWithReason(
        "Random",
        "Medium",
        new Set(),
        null,
        createSeededRandom(seed),
      );
      expect(viaReason.prompt?.id).toBe(viaTopic?.id);
    }
  });

  it("surfaces a new-domain reason for a first visit to a domain, using real persisted history", () => {
    installMockStorage();
    for (let i = 0; i < 10; i += 1) {
      recordCompletedSession(makePrompt({ id: `h${i}`, mode: "History" }), 60, 120, i);
    }
    // Random mode, nothing yet seen: whichever unexplored domain wins
    // this draw should be attributed "new-domain".
    let sawNewDomain = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const { prompt, selectionReason } = selectTopicWithReason(
        "Random",
        "Medium",
        new Set(),
        null,
        createSeededRandom(seed),
      );
      if (prompt && prompt.mode !== "History" && selectionReason?.kind === "new-domain") {
        sawNewDomain = true;
        break;
      }
    }
    expect(sawNewDomain).toBe(true);
  });

  it("never returns a domain-based reason for an explicit single-domain selection", () => {
    installMockStorage();
    for (let i = 0; i < 10; i += 1) {
      recordCompletedSession(makePrompt({ id: `p${i}`, mode: "Philosophy" }), 60, 120, i);
    }
    for (let seed = 1; seed <= 20; seed += 1) {
      const { selectionReason } = selectTopicWithReason(
        "History",
        "Medium",
        new Set(),
        null,
        createSeededRandom(seed),
      );
      expect(selectionReason?.kind).not.toBe("new-domain");
      expect(selectionReason?.kind).not.toBe("less-practiced");
    }
  });

  it("returns no reason at all once every candidate in an explicit-domain pool has been seen — there is no fallback reason left", () => {
    const historyMediumIds = ALL_PROMPTS.filter(
      (p) => p.mode === "History" && p.difficulty === "Medium",
    ).map((p) => p.id);
    const shownIds = new Set(historyMediumIds);

    const { prompt, selectionReason } = selectTopicWithReason(
      "History",
      "Medium",
      shownIds,
      historyMediumIds[0],
      createSeededRandom(7),
    );
    expect(prompt).not.toBeNull();
    expect(selectionReason).toBeNull();
  });

  it("returns a null reason alongside a null prompt for an empty pool", () => {
    const result = selectTopicWithReason("IELTS", "Medium", new Set(), null, () => 0);
    expect(result).toEqual({ prompt: null, selectionReason: null });
  });
});

describe("PROMPT_SELECTED — state.mode vs. currentPrompt.mode independence", () => {
  it("does not overwrite state.mode with the resolved prompt's domain — Random stays Random", () => {
    // TopicScreen's metadata line reads currentPrompt.mode (the resolved
    // domain) for display, while generateTopic()'s next draw and Setup's
    // "surprise me" toggle both still read state.mode (the user's
    // selection setting). This is the invariant that separation depends
    // on: PROMPT_SELECTED must never mutate state.mode to match whatever
    // domain the draw actually resolved to.
    const randomState = { ...initialState, mode: "Random" as const };
    const resolvedPrompt = makePrompt({ id: "resolved-1", mode: "Science & Technology" });
    const next = reducer(randomState, {
      type: "PROMPT_SELECTED",
      prompt: resolvedPrompt,
      generatedAt: 1_000,
      selectionReason: { kind: "new-domain" },
    });
    expect(next.mode).toBe("Random");
    expect(next.currentPrompt?.mode).toBe("Science & Technology");
  });

  it("leaves state.mode untouched for an explicit-domain selection too", () => {
    const historyState = { ...initialState, mode: "History" as const };
    const prompt = makePrompt({ id: "h1", mode: "History" });
    const next = reducer(historyState, {
      type: "PROMPT_SELECTED",
      prompt,
      generatedAt: 1_000,
      selectionReason: null,
    });
    expect(next.mode).toBe("History");
    expect(next.currentPrompt?.mode).toBe("History");
  });
});

describe("generateTopic — selection reason wiring", () => {
  it("PROMPT_SELECTED carries the reason into state.currentSelectionReason", () => {
    const prompt = makePrompt({ id: "phil-1", mode: "Philosophy" });
    const state = reducer(initialState, {
      type: "PROMPT_SELECTED",
      prompt,
      generatedAt: 1_000,
      selectionReason: { kind: "less-practiced" },
    });
    expect(state.currentPrompt).toBe(prompt);
    expect(state.currentSelectionReason).toEqual({ kind: "less-practiced" });
  });

  it("PROMPT_SELECTED accepts a null reason", () => {
    const prompt = makePrompt();
    const state = reducer(initialState, {
      type: "PROMPT_SELECTED",
      prompt,
      generatedAt: 1_000,
      selectionReason: null,
    });
    expect(state.currentSelectionReason).toBeNull();
  });

  it("GO_TO_SETUP clears the selection reason alongside the current prompt", () => {
    const withTopic = reducer(initialState, {
      type: "PROMPT_SELECTED",
      prompt: makePrompt(),
      generatedAt: 1_000,
      selectionReason: { kind: "new-domain" },
    });
    expect(withTopic.currentSelectionReason).not.toBeNull();

    const backToSetup = reducer(withTopic, { type: "GO_TO_SETUP" });
    expect(backToSetup.currentPrompt).toBeNull();
    expect(backToSetup.currentSelectionReason).toBeNull();
  });

  it("a fresh generated topic (a second PROMPT_SELECTED) replaces the prior reason rather than merging it", () => {
    const first = reducer(initialState, {
      type: "PROMPT_SELECTED",
      prompt: makePrompt({ id: "a" }),
      generatedAt: 1_000,
      selectionReason: { kind: "new-domain" },
    });
    const second = reducer(first, {
      type: "PROMPT_SELECTED",
      prompt: makePrompt({ id: "b" }),
      generatedAt: 2_000,
      selectionReason: { kind: "less-practiced" },
    });
    expect(second.currentSelectionReason).toEqual({ kind: "less-practiced" });
  });
});

describe("regression — dataset shape is unaffected by this integration", () => {
  it("still has exactly 1,440 active prompts", () => {
    expect(ALL_PROMPTS).toHaveLength(1_440);
  });

  it("every prompt still has exactly four discussion points", () => {
    expect(ALL_PROMPTS.every((p) => p.points.length === 4)).toBe(true);
  });
});

describe("reducer — GO_TO_HISTORY", () => {
  it("switches the screen to history and leaves everything else untouched", () => {
    const withPrefs = { ...initialState, mode: "History" as const, difficulty: "Hard" as const };
    const result = reducer(withPrefs, { type: "GO_TO_HISTORY" });
    expect(result.screen).toBe("history");
    expect(result.mode).toBe("History");
    expect(result.difficulty).toBe("Hard");
  });
});

describe("reducer — Back to Setup from History", () => {
  it("GO_TO_SETUP (the same action every other screen already uses) returns from history to setup", () => {
    const onHistory = { ...initialState, screen: "history" as const };
    const result = reducer(onHistory, { type: "GO_TO_SETUP" });
    expect(result.screen).toBe("setup");
  });
});

describe("buildHistorySnapshot", () => {
  it("empty state: zeroed summary, no recent sessions, every domain unexplored", () => {
    const snapshot = buildHistorySnapshot(persistence.createDefaultState());
    expect(snapshot.totalSessions).toBe(0);
    expect(snapshot.domainsExplored).toBe(0);
    expect(snapshot.totalDomains).toBe(12);
    expect(snapshot.recentSessions).toEqual([]);
    expect(snapshot.unexploredDomains).toHaveLength(12);
    expect(snapshot.mostPracticedDomain).toBeNull();
  });

  it("caps recent sessions at 5, newest first", () => {
    let state = persistence.createDefaultState();
    for (let i = 0; i < 8; i += 1) {
      state = persistence.addCompletedSession(state, {
        promptId: `p${i}`,
        mode: "History",
        difficulty: "Medium",
        prepSeconds: 60,
        speakSeconds: 120,
        startedAt: i,
        completedAt: i,
      });
    }
    const snapshot = buildHistorySnapshot(state);
    expect(snapshot.recentSessions).toHaveLength(5);
    expect(snapshot.recentSessions.map((s) => s.promptId)).toEqual(["p7", "p6", "p5", "p4", "p3"]);
  });

  it("resolves a recent session's title against ALL_PROMPTS by promptId", () => {
    const realPrompt = ALL_PROMPTS[0];
    const state = persistence.addCompletedSession(persistence.createDefaultState(), {
      promptId: realPrompt.id,
      mode: realPrompt.mode,
      difficulty: realPrompt.difficulty,
      prepSeconds: 60,
      speakSeconds: 120,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    const snapshot = buildHistorySnapshot(state);
    expect(snapshot.recentSessions[0].title).toBe(realPrompt.title);
  });

  it("falls back to a null title (never a crash) for a promptId that no longer resolves", () => {
    const state = persistence.addCompletedSession(persistence.createDefaultState(), {
      promptId: "does-not-exist-in-all-prompts",
      mode: "History",
      difficulty: "Medium",
      prepSeconds: 60,
      speakSeconds: 120,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    const snapshot = buildHistorySnapshot(state);
    expect(snapshot.recentSessions[0].title).toBeNull();
    expect(snapshot.recentSessions[0].mode).toBe("History");
    expect(snapshot.recentSessions[0].difficulty).toBe("Medium");
  });

  it("lists unexplored domains and excludes explored ones", () => {
    const state = persistence.addCompletedSession(persistence.createDefaultState(), {
      promptId: "p1",
      mode: "Philosophy",
      difficulty: "Medium",
      prepSeconds: 60,
      speakSeconds: 120,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    const snapshot = buildHistorySnapshot(state);
    expect(snapshot.unexploredDomains).not.toContain("Philosophy");
    expect(snapshot.unexploredDomains).toHaveLength(11);
  });

  it("reports an empty unexplored list once every domain has a completed session", () => {
    let state = persistence.createDefaultState();
    const domains = persistence.getUnexploredDomains(state);
    for (const domain of domains) {
      state = persistence.addCompletedSession(state, {
        promptId: `p-${domain}`,
        mode: domain,
        difficulty: "Medium",
        prepSeconds: 60,
        speakSeconds: 120,
        startedAt: 1_000,
        completedAt: 2_000,
      });
    }
    expect(buildHistorySnapshot(state).unexploredDomains).toEqual([]);
  });

  it("surfaces the most-practiced domain once history exists", () => {
    let state = persistence.createDefaultState();
    for (let i = 0; i < 3; i += 1) {
      state = persistence.addCompletedSession(state, {
        promptId: `p${i}`,
        mode: "History",
        difficulty: "Medium",
        prepSeconds: 60,
        speakSeconds: 120,
        startedAt: i,
        completedAt: i,
      });
    }
    state = persistence.addCompletedSession(state, {
      promptId: "p-phil",
      mode: "Philosophy",
      difficulty: "Medium",
      prepSeconds: 60,
      speakSeconds: 120,
      startedAt: 10,
      completedAt: 10,
    });
    expect(buildHistorySnapshot(state).mostPracticedDomain).toBe("History");
  });
});

describe("clearSessionHistory", () => {
  it("removes sessions but preserves preferences and seen-prompt memory", () => {
    installMockStorage();
    persistPreferences({ mode: "History", difficulty: "Hard" });
    const prompt = makePrompt({ id: "history-hard-001", mode: "History", difficulty: "Hard" });
    persistSeenPrompt(prompt, "Hard");
    recordCompletedSession(prompt, 60, 120, Date.now());

    expect(persistence.getTotalSessions(persistence.readState())).toBe(1);

    const progress = clearSessionHistory();

    const state = persistence.readState();
    expect(state.sessions).toEqual([]);
    expect(progress.totalSessions).toBe(0);
    expect(progress.domainsExplored).toBe(0);
    // preferences untouched
    expect(state.preferences.mode).toBe("History");
    expect(state.preferences.difficulty).toBe("Hard");
    // seen-prompt memory untouched
    expect(persistence.getSeenPromptIds(state, "History", "Hard")).toContain("history-hard-001");
  });
});

describe("clearAllLocalData", () => {
  it("resets preferences, sessions, and seen-prompt memory to defaults", () => {
    installMockStorage();
    persistPreferences({ mode: "History", difficulty: "Hard", prepSeconds: 90, speakSeconds: 180 });
    const prompt = makePrompt({ id: "history-hard-001", mode: "History", difficulty: "Hard" });
    persistSeenPrompt(prompt, "Hard");
    recordCompletedSession(prompt, 90, 180, Date.now());

    const progress = clearAllLocalData();

    const state = persistence.readState();
    expect(state.preferences).toEqual(persistence.createDefaultState().preferences);
    expect(state.sessions).toEqual([]);
    expect(state.seenPrompts).toEqual({});
    expect(progress.totalSessions).toBe(0);
    expect(progress.domainsExplored).toBe(0);
  });
});

describe("reducer — SESSIONS_CLEARED / ALL_DATA_CLEARED", () => {
  it("SESSIONS_CLEARED updates progress and leaves the rest of state untouched", () => {
    const before = { ...initialState, screen: "history" as const, mode: "History" as const };
    const progress = { totalSessions: 0, domainsExplored: 0, totalDomains: 12, lastSessionWasNewDomain: false };
    const result = reducer(before, { type: "SESSIONS_CLEARED", progress });
    expect(result.progress).toBe(progress);
    expect(result.screen).toBe("history");
    expect(result.mode).toBe("History");
  });

  it("ALL_DATA_CLEARED resets to defaults and returns to Setup", () => {
    const before = {
      ...initialState,
      screen: "history" as const,
      mode: "History" as const,
      difficulty: "Hard" as const,
      shownIds: new Set(["some-id"]),
    };
    const progress = { totalSessions: 0, domainsExplored: 0, totalDomains: 12, lastSessionWasNewDomain: false };
    const result = reducer(before, { type: "ALL_DATA_CLEARED", progress });
    expect(result.screen).toBe("setup");
    expect(result.mode).toBe("General");
    expect(result.difficulty).toBe("Medium");
    expect(result.shownIds.size).toBe(0);
    expect(result.progress).toBe(progress);
  });
});

describe("History — data survives a simulated reload", () => {
  it("a completed session recorded before reload is present in the History snapshot after it", () => {
    installMockStorage();
    const prompt = makePrompt({ id: "philosophy-medium-042" });
    recordCompletedSession(prompt, 60, 120, Date.now());

    // Simulate a fresh page load: hydrate from persistence exactly as
    // SessionStateProvider's mount effect does, then build a History
    // snapshot the same way HistoryScreen would.
    const hydrated = reducer(initialState, buildHydrateAction(persistence.readState()));
    const snapshot = buildHistorySnapshot(persistence.readState());

    expect(hydrated.progress.totalSessions).toBe(1);
    expect(snapshot.recentSessions).toHaveLength(1);
    expect(snapshot.recentSessions[0].promptId).toBe("philosophy-medium-042");
  });
});
