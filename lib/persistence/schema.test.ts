import { describe, expect, it } from "vitest";

import { DEFAULT_PREP_SECONDS, DEFAULT_SPEAK_SECONDS } from "@/lib/constants";

import { CURRENT_VERSION, type PersistenceState, type SessionRecord } from "./types";
import {
  createDefaultPreferences,
  createDefaultState,
  MIGRATIONS,
  parsePersistedState,
  runMigrations,
  type MigrationMap,
} from "./schema";

function validSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "session-1",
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

function validEnvelope(): PersistenceState {
  return {
    version: CURRENT_VERSION,
    preferences: {
      mode: "History",
      difficulty: "Hard",
      prepSeconds: 90,
      speakSeconds: 180,
    },
    sessions: [validSession()],
    seenPrompts: {
      "Philosophy:Medium": [{ id: "philosophy-medium-001", seenAt: 1_000 }],
    },
  };
}

describe("createDefaultState", () => {
  it("is a valid v1 envelope built from the app's real defaults", () => {
    const state = createDefaultState();
    expect(state.version).toBe(CURRENT_VERSION);
    expect(state.sessions).toEqual([]);
    expect(state.seenPrompts).toEqual({});
    expect(state.preferences).toEqual({
      mode: "General",
      difficulty: "Medium",
      prepSeconds: DEFAULT_PREP_SECONDS,
      speakSeconds: DEFAULT_SPEAK_SECONDS,
    });
  });
});

describe("parsePersistedState — happy path", () => {
  it("parses a valid v1 state unchanged", () => {
    const input = validEnvelope();
    expect(parsePersistedState(input)).toEqual(input);
  });
});

describe("parsePersistedState — malformed top-level input", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a bare string (what a failed/garbage JSON.parse might hand back)", "not json"],
    ["a number", 42],
    ["a boolean", true],
    ["an array", []],
  ])("falls back to defaults for %s", (_label, input) => {
    expect(parsePersistedState(input)).toEqual(createDefaultState());
  });
});

describe("parsePersistedState — version handling", () => {
  it("defaults everything when version is missing entirely", () => {
    const withoutVersion: Record<string, unknown> = { ...validEnvelope() };
    delete withoutVersion.version;
    expect(parsePersistedState(withoutVersion)).toEqual(createDefaultState());
  });

  it("defaults everything for an unrecognized version with no migration path", () => {
    expect(parsePersistedState({ ...validEnvelope(), version: 99 })).toEqual(createDefaultState());
    expect(parsePersistedState({ ...validEnvelope(), version: "1" })).toEqual(createDefaultState());
    expect(parsePersistedState({ ...validEnvelope(), version: 0 })).toEqual(createDefaultState());
    expect(parsePersistedState({ ...validEnvelope(), version: 1.5 })).toEqual(createDefaultState());
  });
});

describe("parsePersistedState — per-section defaulting", () => {
  it("defaults only preferences when preferences is missing", () => {
    const input = validEnvelope();
    const rest: Record<string, unknown> = { ...input };
    delete rest.preferences;
    const result = parsePersistedState(rest);
    expect(result.preferences).toEqual(createDefaultPreferences());
    expect(result.sessions).toEqual(input.sessions);
    expect(result.seenPrompts).toEqual(input.seenPrompts);
  });

  it("defaults only preferences when preferences is malformed", () => {
    const input = validEnvelope();
    const result = parsePersistedState({ ...input, preferences: { mode: "Not A Domain" } });
    expect(result.preferences).toEqual(createDefaultPreferences());
    expect(result.sessions).toEqual(input.sessions);
    expect(result.seenPrompts).toEqual(input.seenPrompts);
  });

  it("defaults only sessions when sessions is missing", () => {
    const input = validEnvelope();
    const rest: Record<string, unknown> = { ...input };
    delete rest.sessions;
    const result = parsePersistedState(rest);
    expect(result.sessions).toEqual([]);
    expect(result.preferences).toEqual(input.preferences);
    expect(result.seenPrompts).toEqual(input.seenPrompts);
  });

  it("defaults only sessions when sessions is present but not an array", () => {
    const input = validEnvelope();
    const result = parsePersistedState({ ...input, sessions: "not-an-array" });
    expect(result.sessions).toEqual([]);
    expect(result.preferences).toEqual(input.preferences);
  });

  it("defaults only seenPrompts when seenPrompts is missing", () => {
    const input = validEnvelope();
    const rest: Record<string, unknown> = { ...input };
    delete rest.seenPrompts;
    const result = parsePersistedState(rest);
    expect(result.seenPrompts).toEqual({});
    expect(result.preferences).toEqual(input.preferences);
    expect(result.sessions).toEqual(input.sessions);
  });

  it("defaults only seenPrompts when seenPrompts is present but not an object", () => {
    const input = validEnvelope();
    const result = parsePersistedState({ ...input, seenPrompts: ["not", "an", "object"] });
    expect(result.seenPrompts).toEqual({});
    expect(result.preferences).toEqual(input.preferences);
  });
});

describe("parsePersistedState — malformed collection entries are discarded, not the whole collection", () => {
  it("drops individually malformed session records and keeps the valid ones", () => {
    const good = validSession({ id: "good-1" });
    const input = validEnvelope();
    const result = parsePersistedState({
      ...input,
      sessions: [
        good,
        { id: "missing-fields" },
        { ...validSession({ id: "bad-mode" }), mode: "Random" }, // Random is never a real domain
        { ...validSession({ id: "bad-difficulty" }), difficulty: "Extreme" },
        { ...validSession({ id: "bad-order" }), startedAt: 2_000, completedAt: 1_000 },
        null,
        "not an object",
      ],
    });
    expect(result.sessions).toEqual([good]);
  });

  it("drops individually malformed seen-prompt entries and whole malformed buckets, keeps the rest", () => {
    const input = validEnvelope();
    const result = parsePersistedState({
      ...input,
      seenPrompts: {
        "Philosophy:Medium": [
          { id: "keep-me", seenAt: 500 },
          { id: "", seenAt: 500 },
          { id: "missing-seenAt" },
          null,
        ],
        "Not A Domain:Medium": [{ id: "dropped-bucket", seenAt: 1 }],
      },
    });
    expect(result.seenPrompts).toEqual({
      "Philosophy:Medium": [{ id: "keep-me", seenAt: 500 }],
    });
  });
});

describe("migration runner", () => {
  it("can execute a synthetic v0 -> v1 migration", () => {
    const migrations: MigrationMap = {
      0: (old) => ({ ...old, version: 1, migratedNote: "v0-to-v1" }),
    };
    const result = runMigrations({ version: 0, preferences: {} }, migrations, 1);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(1);
    expect(result?.migratedNote).toBe("v0-to-v1");
  });

  it("chains multiple ordered migrations to reach the target version", () => {
    const migrations: MigrationMap = {
      0: (old) => ({ ...old, version: 1 }),
      1: (old) => ({ ...old, version: 2, chained: true }),
    };
    const result = runMigrations({ version: 0 }, migrations, 2);
    expect(result).toEqual({ version: 2, chained: true });
  });

  it("returns null when no migration path exists for the starting version", () => {
    expect(runMigrations({ version: 0 }, {}, 1)).toBeNull();
  });

  it("the real MIGRATIONS table is empty — there is no predecessor to v1", () => {
    expect(MIGRATIONS).toEqual({});
  });
});

describe("parsePersistedState — output always conforms to the v1 envelope shape", () => {
  it.each([
    ["default (null input)", null],
    ["a fully valid state", validEnvelope()],
    ["a partially malformed state", { version: CURRENT_VERSION, sessions: "oops" }],
  ])("for %s", (_label, input) => {
    const result = parsePersistedState(input);
    expect(result.version).toBe(CURRENT_VERSION);
    expect(Array.isArray(result.sessions)).toBe(true);
    expect(typeof result.seenPrompts).toBe("object");
    expect(result.seenPrompts).not.toBeNull();
    expect(Array.isArray(result.seenPrompts)).toBe(false);
    expect(result.preferences).toMatchObject({
      mode: expect.any(String),
      difficulty: expect.any(String),
      prepSeconds: expect.any(Number),
      speakSeconds: expect.any(Number),
    });
  });
});
