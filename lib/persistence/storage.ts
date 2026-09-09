import { createDefaultState, parsePersistedState } from "./schema";
import { MAX_SESSIONS, pruneSessions } from "./sessions";
import type { PersistenceState } from "./types";

/** The only localStorage key this app writes. Everything lives in one JSON envelope. */
export const STORAGE_KEY = "oratio.state";

/**
 * The one function in this module allowed to see whether localStorage
 * itself is reachable. Wrapped in try/catch because *accessing* the
 * property (not just calling a method on it) can throw in some
 * browsers' restrictive privacy modes.
 */
function getLocalStorage(): Storage | null {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads and validates the persisted state. Never throws: unavailable
 * storage, a missing key, malformed JSON, or an unexpected shape all
 * fall back to createDefaultState() via parsePersistedState()'s own
 * defaulting — this function only adds the localStorage/JSON layer on
 * top of that boundary.
 */
export function readState(): PersistenceState {
  const storage = getLocalStorage();
  if (!storage) return createDefaultState();

  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return createDefaultState();
  }

  if (raw === null) return createDefaultState();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createDefaultState();
  }

  return parsePersistedState(parsed);
}

function tryWrite(storage: Storage, state: PersistenceState): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Persists `state`. Never throws into the caller — this is a
 * fire-and-forget write from the UI's point of view. A failed write
 * (quota exceeded, storage unavailable, a serialization error) is
 * retried once after pruning `sessions` to MAX_SESSIONS, then
 * abandoned silently if it still fails.
 */
export function writeState(state: PersistenceState): void {
  const storage = getLocalStorage();
  if (!storage) return;

  if (tryWrite(storage, state)) return;

  const prunedState: PersistenceState = {
    ...state,
    sessions: pruneSessions(state.sessions, MAX_SESSIONS),
  };
  tryWrite(storage, prunedState);
}
