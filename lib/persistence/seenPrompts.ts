import type { Difficulty, Mode } from "@/data/prompts";

import { parsePersistedState } from "./schema";
import type { PersistenceState, SeenPromptBuckets, SeenPromptEntry } from "./types";

/** The full pool size for one (mode, difficulty) combination — 120 prompts/domain ÷ 3 difficulties. */
export const MAX_SEEN_PER_BUCKET = 40;

/**
 * "Random" can never appear here — `mode` is typed as `Mode`, not
 * `Mode | "Random"`, so a prompt selected via the "Random" option is
 * always recorded under its own real domain (the caller resolves
 * `prompt.mode`, not the user's chosen "Random" setting, before
 * calling markPromptSeen). This matches how lib/prompt-engine.ts's
 * selectPrompt() pools candidates by the *prompt's* mode. schema.ts's
 * bucket-key validation rejects a "Random:*" key as a second,
 * independent line of defense if that contract is ever bypassed.
 */
export function bucketKey(mode: Mode, difficulty: Difficulty): string {
  return `${mode}:${difficulty}`;
}

/** Keeps the newest `limit` entries, sorted newest-first — oldest entries are pruned first. */
export function pruneSeenEntries(
  entries: SeenPromptEntry[],
  limit: number = MAX_SEEN_PER_BUCKET,
): SeenPromptEntry[] {
  return [...entries].sort((a, b) => b.seenAt - a.seenAt).slice(0, limit);
}

/** IDs seen for this mode/difficulty, for selectPrompt()-style repeat avoidance. */
export function getSeenPromptIds(
  state: PersistenceState,
  mode: Mode,
  difficulty: Difficulty,
): string[] {
  const entries = state.seenPrompts[bucketKey(mode, difficulty)] ?? [];
  return entries.map((entry) => entry.id);
}

/**
 * Every seen id across every bucket, regardless of mode/difficulty.
 * lib/prompt-engine.ts's selectPrompt() already takes a single flat
 * `shownIds` set (it pre-dates buckets and stays untouched by this
 * layer) — this is how a caller seeds that flat set from persisted
 * history on load, without selectPrompt() ever needing to know buckets
 * exist.
 */
export function getAllSeenPromptIds(state: PersistenceState): string[] {
  return Object.values(state.seenPrompts)
    .flat()
    .map((entry) => entry.id);
}

/**
 * Marks a prompt as seen for repeat-avoidance purposes only — entirely
 * independent of session history (see sessions.ts). A topic that's
 * generated and then abandoned still updates this bucket, even though
 * it never produces a SessionRecord; the two concerns are tracked on
 * different triggers by design.
 */
export function markPromptSeen(
  state: PersistenceState,
  mode: Mode,
  difficulty: Difficulty,
  promptId: string,
  seenAt: number = Date.now(),
): PersistenceState {
  const key = bucketKey(mode, difficulty);
  const existing = state.seenPrompts[key] ?? [];
  const withoutDuplicate = existing.filter((entry) => entry.id !== promptId);
  const updatedBucket = pruneSeenEntries([{ id: promptId, seenAt }, ...withoutDuplicate]);

  const seenPrompts: SeenPromptBuckets = {
    ...state.seenPrompts,
    [key]: updatedBucket,
  };

  return parsePersistedState({ ...state, seenPrompts });
}
