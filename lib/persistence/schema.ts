import type { Difficulty, Mode } from "@/data/prompts";
import {
  DEFAULT_PREP_SECONDS,
  DEFAULT_SPEAK_SECONDS,
  DIFFICULTIES,
  DOMAINS,
  MODES,
  PREP_BOUNDS,
  SPEAK_BOUNDS,
} from "@/lib/constants";

import {
  CURRENT_VERSION,
  type PersistenceState,
  type SeenPromptBuckets,
  type SeenPromptEntry,
  type SessionRecord,
  type StoredPreferences,
} from "./types";

/**
 * lib/constants.ts has no exported default mode/difficulty — only
 * lib/session-context.tsx's (unexported) initialState does, and that
 * module is React-coupled, so it can't be imported here without
 * breaking this layer's framework independence. These mirror it.
 */
const DEFAULT_MODE: Mode = "General";
const DEFAULT_DIFFICULTY: Difficulty = "Medium";

/* ------------------------------------------------------------------ */
/* Defaults                                                            */
/* ------------------------------------------------------------------ */

export function createDefaultPreferences(): StoredPreferences {
  return {
    mode: DEFAULT_MODE,
    difficulty: DEFAULT_DIFFICULTY,
    prepSeconds: DEFAULT_PREP_SECONDS,
    speakSeconds: DEFAULT_SPEAK_SECONDS,
  };
}

export function createDefaultSessions(): SessionRecord[] {
  return [];
}

export function createDefaultSeenPrompts(): SeenPromptBuckets {
  return {};
}

export function createDefaultState(): PersistenceState {
  return {
    version: CURRENT_VERSION,
    preferences: createDefaultPreferences(),
    sessions: createDefaultSessions(),
    seenPrompts: createDefaultSeenPrompts(),
  };
}

/* ------------------------------------------------------------------ */
/* Low-level guards                                                    */
/* ------------------------------------------------------------------ */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isDurationInBounds(
  value: unknown,
  bounds: { min: number; max: number },
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= bounds.min &&
    value <= bounds.max
  );
}

function isPreferenceMode(value: unknown): value is Mode | "Random" {
  return typeof value === "string" && (MODES as string[]).includes(value);
}

function isDomainMode(value: unknown): value is Mode {
  return typeof value === "string" && (DOMAINS as string[]).includes(value);
}

function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === "string" && (DIFFICULTIES as string[]).includes(value);
}

/* ------------------------------------------------------------------ */
/* Section readers — each independently falls back to its own default  */
/* ------------------------------------------------------------------ */

function readPreferences(input: unknown): StoredPreferences {
  if (!isPlainObject(input)) return createDefaultPreferences();

  const { mode, difficulty, prepSeconds, speakSeconds } = input;
  const valid =
    isPreferenceMode(mode) &&
    isDifficulty(difficulty) &&
    isDurationInBounds(prepSeconds, PREP_BOUNDS) &&
    isDurationInBounds(speakSeconds, SPEAK_BOUNDS);

  if (!valid) return createDefaultPreferences();

  return {
    mode: mode as Mode | "Random",
    difficulty: difficulty as Difficulty,
    prepSeconds: prepSeconds as number,
    speakSeconds: speakSeconds as number,
  };
}

function isValidSessionRecord(value: unknown): value is SessionRecord {
  if (!isPlainObject(value)) return false;
  const { id, promptId, mode, difficulty, prepSeconds, speakSeconds, startedAt, completedAt } =
    value;

  return (
    isNonEmptyString(id) &&
    isNonEmptyString(promptId) &&
    isDomainMode(mode) &&
    isDifficulty(difficulty) &&
    isDurationInBounds(prepSeconds, PREP_BOUNDS) &&
    isDurationInBounds(speakSeconds, SPEAK_BOUNDS) &&
    isFiniteTimestamp(startedAt) &&
    isFiniteTimestamp(completedAt) &&
    completedAt >= startedAt
  );
}

/** Malformed individual records are discarded; a single bad record never defaults the whole array. */
function readSessions(input: unknown): SessionRecord[] {
  if (!Array.isArray(input)) return createDefaultSessions();
  return input.filter(isValidSessionRecord);
}

function isValidSeenPromptEntry(value: unknown): value is SeenPromptEntry {
  if (!isPlainObject(value)) return false;
  const { id, seenAt } = value;
  return isNonEmptyString(id) && isFiniteTimestamp(seenAt);
}

function isValidBucketKey(key: string): boolean {
  const separator = key.indexOf(":");
  if (separator === -1) return false;
  const mode = key.slice(0, separator);
  const difficulty = key.slice(separator + 1);
  return isDomainMode(mode) && isDifficulty(difficulty);
}

/** Malformed buckets/entries are dropped individually; valid buckets and entries are kept. */
function readSeenPrompts(input: unknown): SeenPromptBuckets {
  if (!isPlainObject(input)) return createDefaultSeenPrompts();

  const result: SeenPromptBuckets = {};
  for (const [bucketKey, entries] of Object.entries(input)) {
    if (!isValidBucketKey(bucketKey) || !Array.isArray(entries)) continue;
    const validEntries = entries.filter(isValidSeenPromptEntry);
    if (validEntries.length > 0) {
      result[bucketKey] = validEntries;
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Migration runner                                                     */
/*                                                                        */
/* Persistence didn't exist before this feature, so there is no real     */
/* v0 -> v1 migration and MIGRATIONS is empty. The runner is still a     */
/* real, independently testable mechanism so it's proven correct before */
/* it's ever needed for a real future version bump.                     */
/* ------------------------------------------------------------------ */

export type VersionedRecord = Record<string, unknown> & { version?: unknown };
export type Migration = (state: VersionedRecord) => VersionedRecord;
export type MigrationMap = Record<number, Migration>;

export const MIGRATIONS: MigrationMap = {};

/**
 * Applies ordered migrations starting from `state`'s own version up to
 * `targetVersion`. Returns null if no migration path exists (an
 * unrecognized/missing version, or a gap in `migrations`) — callers
 * must fall back to defaults in that case, never throw.
 */
export function runMigrations(
  state: VersionedRecord,
  migrations: MigrationMap,
  targetVersion: number,
): VersionedRecord | null {
  let current = state;
  let version = typeof current.version === "number" ? current.version : 0;

  while (version < targetVersion) {
    const migrate = migrations[version];
    if (!migrate) return null;
    current = migrate(current);
    version = typeof current.version === "number" ? current.version : version + 1;
  }

  return version === targetVersion ? current : null;
}

/* ------------------------------------------------------------------ */
/* Public boundary                                                      */
/* ------------------------------------------------------------------ */

function resolveEnvelope(raw: Record<string, unknown>): Record<string, unknown> | null {
  if (raw.version === CURRENT_VERSION) {
    return raw;
  }

  const isMigratableVersion =
    typeof raw.version === "number" &&
    Number.isInteger(raw.version) &&
    raw.version >= 0 &&
    raw.version < CURRENT_VERSION;

  if (isMigratableVersion) {
    const migrated = runMigrations(raw, MIGRATIONS, CURRENT_VERSION);
    if (migrated && migrated.version === CURRENT_VERSION) {
      return migrated;
    }
  }

  return null;
}

/**
 * The one boundary allowed to see unvalidated, possibly-corrupted
 * persisted input. Accepts anything — an already-`JSON.parse`d value;
 * this layer never touches localStorage or does its own JSON parsing —
 * and always returns a fully valid v1 PersistenceState. Never throws.
 */
export function parsePersistedState(raw: unknown): PersistenceState {
  if (!isPlainObject(raw)) {
    return createDefaultState();
  }

  const envelope = resolveEnvelope(raw);
  if (envelope === null) {
    return createDefaultState();
  }

  return {
    version: CURRENT_VERSION,
    preferences: readPreferences(envelope.preferences),
    sessions: readSessions(envelope.sessions),
    seenPrompts: readSeenPrompts(envelope.seenPrompts),
  };
}
