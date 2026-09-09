import type { Difficulty, Mode } from "@/data/prompts";

import { parsePersistedState } from "./schema";
import type { PersistenceState, SessionRecord } from "./types";

/** A generous multi-year ceiling at realistic usage; see the design audit for the sizing. */
export const MAX_SESSIONS = 500;

export interface CompletedSessionInput {
  promptId: string;
  mode: Mode;
  difficulty: Difficulty;
  prepSeconds: number;
  speakSeconds: number;
  startedAt: number;
  /** Defaults to Date.now() — override only for deterministic tests/replays. */
  completedAt?: number;
}

function createSessionId(): string {
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  // Fallback for environments without Web Crypto — still unique enough
  // for a client-local id with no coordination requirement.
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getSessions(state: PersistenceState): SessionRecord[] {
  return state.sessions;
}

/** Keeps the newest `limit` sessions, sorted newest-first, regardless of input order. */
export function pruneSessions(
  sessions: SessionRecord[],
  limit: number = MAX_SESSIONS,
): SessionRecord[] {
  return [...sessions].sort((a, b) => b.completedAt - a.completedAt).slice(0, limit);
}

/**
 * Records one completed session. There is deliberately no "abandoned"
 * variant of this function — a session that never reaches Session
 * Complete is simply never passed here at all, so presence in
 * state.sessions always means completion (see SessionRecord's own
 * doc comment in types.ts).
 */
export function addCompletedSession(
  state: PersistenceState,
  input: CompletedSessionInput,
): PersistenceState {
  const record: SessionRecord = {
    id: createSessionId(),
    promptId: input.promptId,
    mode: input.mode,
    difficulty: input.difficulty,
    prepSeconds: input.prepSeconds,
    speakSeconds: input.speakSeconds,
    startedAt: input.startedAt,
    completedAt: input.completedAt ?? Date.now(),
  };

  const sessions = pruneSessions([record, ...state.sessions]);
  return parsePersistedState({ ...state, sessions });
}

/** Removes all session history. Preferences and seenPrompts are untouched. */
export function clearSessions(state: PersistenceState): PersistenceState {
  return parsePersistedState({ ...state, sessions: [] });
}
