import { afterEach, describe, expect, it, vi } from "vitest";

import { MAX_SESSIONS } from "./sessions";
import { createDefaultState } from "./schema";
import type { PersistenceState, SessionRecord } from "./types";
import { readState, STORAGE_KEY, writeState } from "./storage";

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "id",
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

/** A minimal in-memory localStorage substitute, with methods swappable per test. */
function createMockStorage(overrides: {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
} = {}) {
  const store = new Map<string, string>();
  const getItem = overrides.getItem ?? ((key: string) => (store.has(key) ? store.get(key)! : null));
  const setItem = overrides.setItem ?? ((key: string, value: string) => void store.set(key, value));
  return {
    store,
    mock: {
      length: 0,
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (key: string) => void store.delete(key),
      getItem,
      setItem,
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readState", () => {
  it("returns defaults when localStorage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readState()).toEqual(createDefaultState());
  });

  it("returns defaults when nothing has been written yet", () => {
    const { mock } = createMockStorage();
    vi.stubGlobal("localStorage", mock);
    expect(readState()).toEqual(createDefaultState());
  });

  it("returns defaults for malformed JSON", () => {
    const { mock, store } = createMockStorage();
    store.set(STORAGE_KEY, "{not valid json");
    vi.stubGlobal("localStorage", mock);
    expect(readState()).toEqual(createDefaultState());
  });

  it("returns defaults for valid JSON that isn't a valid envelope", () => {
    const { mock, store } = createMockStorage();
    store.set(STORAGE_KEY, JSON.stringify(42));
    vi.stubGlobal("localStorage", mock);
    expect(readState()).toEqual(createDefaultState());
  });

  it("returns defaults when getItem itself throws", () => {
    const { mock } = createMockStorage({
      getItem: () => {
        throw new Error("blocked");
      },
    });
    vi.stubGlobal("localStorage", mock);
    expect(readState()).toEqual(createDefaultState());
  });

  it("returns defaults when accessing localStorage itself throws", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      expect(readState()).toEqual(createDefaultState());
    } finally {
      // Cleans up a property defined manually above, not via vi.stubGlobal,
      // so it isn't covered by the afterEach's vi.unstubAllGlobals().
      // @ts-expect-error the ambient `localStorage` global isn't optional
      delete globalThis.localStorage;
    }
  });

  it("parses a validly-stored v1 envelope through parsePersistedState", () => {
    const { mock, store } = createMockStorage();
    const state: PersistenceState = {
      ...createDefaultState(),
      preferences: { mode: "History", difficulty: "Hard", prepSeconds: 90, speakSeconds: 180 },
    };
    store.set(STORAGE_KEY, JSON.stringify(state));
    vi.stubGlobal("localStorage", mock);
    expect(readState()).toEqual(state);
  });
});

describe("writeState", () => {
  it("does nothing (and doesn't throw) when localStorage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => writeState(createDefaultState())).not.toThrow();
  });

  it("writes state that readState() then reads back unchanged", () => {
    const { mock } = createMockStorage();
    vi.stubGlobal("localStorage", mock);
    const state = { ...createDefaultState(), sessions: [makeSession()] };
    writeState(state);
    expect(readState()).toEqual(state);
  });

  it("never throws when setItem always fails", () => {
    const { mock } = createMockStorage({
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    vi.stubGlobal("localStorage", mock);
    expect(() => writeState(createDefaultState())).not.toThrow();
  });

  it("retries once after pruning sessions to the configured cap when the first write fails", () => {
    const { mock, store } = createMockStorage();
    let calls = 0;
    const realSetItem = mock.setItem;
    mock.setItem = (key: string, value: string) => {
      calls += 1;
      if (calls === 1) {
        throw new Error("QuotaExceededError");
      }
      realSetItem(key, value);
    };
    vi.stubGlobal("localStorage", mock);

    const oversizedSessions = Array.from({ length: MAX_SESSIONS + 25 }, (_, i) =>
      makeSession({ id: `s${i}`, completedAt: i }),
    );
    const state = { ...createDefaultState(), sessions: oversizedSessions };

    writeState(state);

    expect(calls).toBe(2);
    const stored = JSON.parse(store.get(STORAGE_KEY)!) as PersistenceState;
    expect(stored.sessions).toHaveLength(MAX_SESSIONS);
  });

  it("gives up silently if the retry also fails", () => {
    const { mock } = createMockStorage({
      setItem: () => {
        throw new Error("still full");
      },
    });
    vi.stubGlobal("localStorage", mock);
    expect(() => writeState({ ...createDefaultState(), sessions: [makeSession()] })).not.toThrow();
  });
});
