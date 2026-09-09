import type { Difficulty, Mode } from "@/data/prompts";

/**
 * Bumped whenever the persisted envelope's shape changes in a
 * backward-incompatible way. schema.ts's migration runner migrates
 * older envelopes up to this version.
 */
export const CURRENT_VERSION = 1 as const;

export interface StoredPreferences {
  mode: Mode | "Random";
  difficulty: Difficulty;
  prepSeconds: number;
  speakSeconds: number;
}

/**
 * Every record here represents a completed session — the app reached
 * Session Complete, whether the timer expired naturally or "Finish
 * Session" was clicked manually. A topic that was generated and then
 * abandoned is never turned into a record, so there is no `completed`
 * flag: presence in this array *is* completion, and `completedAt` is
 * always a real timestamp, never null.
 */
export interface SessionRecord {
  id: string;
  promptId: string;
  mode: Mode;
  difficulty: Difficulty;
  prepSeconds: number;
  speakSeconds: number;
  startedAt: number;
  completedAt: number;
}

export interface SeenPromptEntry {
  id: string;
  seenAt: number;
}

/** Keyed by `${mode}:${difficulty}`, mirroring how selectPrompt() pools prompts. */
export type SeenPromptBuckets = Record<string, SeenPromptEntry[]>;

export interface PersistenceState {
  version: typeof CURRENT_VERSION;
  preferences: StoredPreferences;
  sessions: SessionRecord[];
  seenPrompts: SeenPromptBuckets;
}
