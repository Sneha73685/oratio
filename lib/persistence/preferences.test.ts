import { describe, expect, it } from "vitest";

import { DEFAULT_PREP_SECONDS, DEFAULT_SPEAK_SECONDS } from "@/lib/constants";

import { getPreferences, setDifficulty, setMode, setPrepSeconds, setSpeakSeconds, updatePreferences } from "./preferences";
import { createDefaultState, createDefaultPreferences } from "./schema";

describe("getPreferences", () => {
  it("reads the preferences section straight off the state", () => {
    const state = createDefaultState();
    expect(getPreferences(state)).toEqual(state.preferences);
  });
});

describe("setMode / setDifficulty / setPrepSeconds / setSpeakSeconds", () => {
  it("each updates only its own field", () => {
    const state = createDefaultState();

    const afterMode = setMode(state, "Philosophy");
    expect(afterMode.preferences.mode).toBe("Philosophy");
    expect(afterMode.preferences.difficulty).toBe(state.preferences.difficulty);

    const afterDifficulty = setDifficulty(afterMode, "Hard");
    expect(afterDifficulty.preferences.difficulty).toBe("Hard");
    expect(afterDifficulty.preferences.mode).toBe("Philosophy");

    const afterPrep = setPrepSeconds(afterDifficulty, 90);
    expect(afterPrep.preferences.prepSeconds).toBe(90);

    const afterSpeak = setSpeakSeconds(afterPrep, 180);
    expect(afterSpeak.preferences.speakSeconds).toBe(180);
    expect(afterSpeak.preferences).toEqual({
      mode: "Philosophy",
      difficulty: "Hard",
      prepSeconds: 90,
      speakSeconds: 180,
    });
  });

  it("setMode accepts Random", () => {
    const state = createDefaultState();
    expect(setMode(state, "Random").preferences.mode).toBe("Random");
  });

  it("leaves sessions and seenPrompts untouched", () => {
    const state = {
      ...createDefaultState(),
      sessions: [],
      seenPrompts: { "Philosophy:Medium": [{ id: "p1", seenAt: 1 }] },
    };
    const result = setMode(state, "History");
    expect(result.seenPrompts).toEqual(state.seenPrompts);
  });
});

describe("updatePreferences", () => {
  it("merges multiple fields at once", () => {
    const state = createDefaultState();
    const result = updatePreferences(state, { mode: "History", difficulty: "Easy" });
    expect(result.preferences).toEqual({
      mode: "History",
      difficulty: "Easy",
      prepSeconds: DEFAULT_PREP_SECONDS,
      speakSeconds: DEFAULT_SPEAK_SECONDS,
    });
  });

  it("is validated through the schema boundary — an invalid update resets preferences to defaults", () => {
    const state = updatePreferences(createDefaultState(), { mode: "History", difficulty: "Hard" });
    const result = updatePreferences(state, { prepSeconds: -5 });
    expect(result.preferences).toEqual(createDefaultPreferences());
  });

  it("rejects a mode that doesn't exist in the active taxonomy", () => {
    const result = updatePreferences(createDefaultState(), {
      // @ts-expect-error deliberately invalid at the boundary
      mode: "Not A Domain",
    });
    expect(result.preferences).toEqual(createDefaultPreferences());
  });
});
