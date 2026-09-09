import { afterEach, describe, expect, it, vi } from "vitest";

import * as persistence from "./index";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("public persistence API", () => {
  it("exposes every function a consumer needs without reaching into the internal modules", () => {
    expect(typeof persistence.readState).toBe("function");
    expect(typeof persistence.writeState).toBe("function");
    expect(typeof persistence.createDefaultState).toBe("function");
    expect(typeof persistence.getPreferences).toBe("function");
    expect(typeof persistence.updatePreferences).toBe("function");
    expect(typeof persistence.setMode).toBe("function");
    expect(typeof persistence.setDifficulty).toBe("function");
    expect(typeof persistence.setPrepSeconds).toBe("function");
    expect(typeof persistence.setSpeakSeconds).toBe("function");
    expect(typeof persistence.getSessions).toBe("function");
    expect(typeof persistence.addCompletedSession).toBe("function");
    expect(typeof persistence.clearSessions).toBe("function");
    expect(typeof persistence.pruneSessions).toBe("function");
    expect(typeof persistence.getSeenPromptIds).toBe("function");
    expect(typeof persistence.getAllSeenPromptIds).toBe("function");
    expect(typeof persistence.markPromptSeen).toBe("function");
    expect(typeof persistence.pruneSeenEntries).toBe("function");
    expect(typeof persistence.bucketKey).toBe("function");
    expect(typeof persistence.getTotalSessions).toBe("function");
    expect(typeof persistence.getTotalSpeakingSeconds).toBe("function");
    expect(typeof persistence.getUniquePromptsCompleted).toBe("function");
    expect(typeof persistence.getDomainCoverage).toBe("function");
    expect(typeof persistence.getDifficultyDistribution).toBe("function");
    expect(typeof persistence.getRecentSessions).toBe("function");
    expect(typeof persistence.getUnexploredDomains).toBe("function");
    expect(typeof persistence.hasCompletedDomain).toBe("function");
    expect(typeof persistence.hasSeenPrompt).toBe("function");
    expect(persistence.MAX_SESSIONS).toBe(500);
    expect(persistence.MAX_SEEN_PER_BUCKET).toBe(40);
    expect(persistence.CURRENT_VERSION).toBe(1);
    expect(persistence.STORAGE_KEY).toBe("oratio.state");
  });

  it("supports a full end-to-end flow through the public API alone", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      length: 0,
    });

    let state = persistence.readState();
    state = persistence.setMode(state, "Philosophy");
    state = persistence.setDifficulty(state, "Hard");
    state = persistence.markPromptSeen(state, "Philosophy", "Hard", "philosophy-hard-001", 1_000);
    state = persistence.addCompletedSession(state, {
      promptId: "philosophy-hard-001",
      mode: "Philosophy",
      difficulty: "Hard",
      prepSeconds: 90,
      speakSeconds: 180,
      startedAt: 1_000,
      completedAt: 2_000,
    });
    persistence.writeState(state);

    const reloaded = persistence.readState();
    expect(reloaded.preferences.mode).toBe("Philosophy");
    expect(reloaded.preferences.difficulty).toBe("Hard");
    expect(persistence.getTotalSessions(reloaded)).toBe(1);
    expect(persistence.hasSeenPrompt(reloaded, "Philosophy", "Hard", "philosophy-hard-001")).toBe(true);
    expect(persistence.hasCompletedDomain(reloaded, "Philosophy")).toBe(true);
  });
});
