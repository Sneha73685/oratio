/**
 * Public surface of the local memory layer. Consumers (eventually
 * lib/session-context.tsx, and only that module — see the architecture
 * rule that components never touch persistence directly) import from
 * here and never need to know the work is split across storage.ts,
 * preferences.ts, sessions.ts, seenPrompts.ts, derive.ts, and
 * schema.ts underneath.
 */

export type {
  PersistenceState,
  SeenPromptBuckets,
  SeenPromptEntry,
  SessionRecord,
  StoredPreferences,
} from "./types";
export { CURRENT_VERSION } from "./types";

export { createDefaultState } from "./schema";

export { readState, STORAGE_KEY, writeState } from "./storage";

export {
  getPreferences,
  setDifficulty,
  setMode,
  setPrepSeconds,
  setSpeakSeconds,
  updatePreferences,
} from "./preferences";

export {
  addCompletedSession,
  clearSessions,
  getSessions,
  MAX_SESSIONS,
  pruneSessions,
  type CompletedSessionInput,
} from "./sessions";

export {
  bucketKey,
  getAllSeenPromptIds,
  getSeenPromptIds,
  markPromptSeen,
  MAX_SEEN_PER_BUCKET,
  pruneSeenEntries,
} from "./seenPrompts";

export {
  getDifficultyDistribution,
  getDomainCoverage,
  getMostPracticedDomain,
  getRecentSessions,
  getTotalSessions,
  getTotalSpeakingSeconds,
  getUniquePromptsCompleted,
  getUnexploredDomains,
  hasCompletedDomain,
  hasSeenPrompt,
  type DomainCoverage,
} from "./derive";
