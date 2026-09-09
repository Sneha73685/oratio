import type { Difficulty, Mode } from "@/data/prompts";

import { parsePersistedState } from "./schema";
import type { PersistenceState, StoredPreferences } from "./types";

export function getPreferences(state: PersistenceState): StoredPreferences {
  return state.preferences;
}

/**
 * Merges `updates` onto the current preferences and re-validates the
 * result through parsePersistedState() — the same boundary a freshly
 * loaded state passes through. Bounds/enum checks (PREP_BOUNDS,
 * SPEAK_BOUNDS, the real domain/difficulty lists) live only in
 * schema.ts, so nothing here duplicates them. An update that fails
 * validation resets preferences to defaults, matching schema.ts's
 * whole-object contract — this never produces a partially-invalid
 * preferences object.
 */
export function updatePreferences(
  state: PersistenceState,
  updates: Partial<StoredPreferences>,
): PersistenceState {
  const candidate = {
    ...state,
    preferences: { ...state.preferences, ...updates },
  };
  return parsePersistedState(candidate);
}

export function setMode(state: PersistenceState, mode: Mode | "Random"): PersistenceState {
  return updatePreferences(state, { mode });
}

export function setDifficulty(state: PersistenceState, difficulty: Difficulty): PersistenceState {
  return updatePreferences(state, { difficulty });
}

export function setPrepSeconds(state: PersistenceState, prepSeconds: number): PersistenceState {
  return updatePreferences(state, { prepSeconds });
}

export function setSpeakSeconds(state: PersistenceState, speakSeconds: number): PersistenceState {
  return updatePreferences(state, { speakSeconds });
}
