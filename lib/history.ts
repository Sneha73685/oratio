import type { Difficulty, Mode, Prompt } from "@/data/prompts";
import type { SessionRecord } from "@/lib/persistence/types";

/**
 * A completed session resolved for display: the question text is
 * joined in from `allPrompts` at read time (see the note on
 * SessionRecord in lib/persistence/types.ts — title/points are
 * deliberately not duplicated into the persisted record), never
 * stored. `title` is null when the record's promptId no longer
 * resolves, so a caller can render a graceful metadata-only row
 * instead of a blank or broken one.
 */
export interface RecentSessionView {
  id: string;
  promptId: string;
  title: string | null;
  mode: Mode;
  difficulty: Difficulty;
  completedAt: number;
}

/** Pure — takes `allPrompts` explicitly rather than importing ALL_PROMPTS, so it's testable with a small synthetic list. */
export function resolveRecentSessions(
  sessions: readonly SessionRecord[],
  allPrompts: readonly Prompt[],
): RecentSessionView[] {
  return sessions.map((session) => {
    const prompt = allPrompts.find((candidate) => candidate.id === session.promptId);
    return {
      id: session.id,
      promptId: session.promptId,
      title: prompt?.title ?? null,
      mode: session.mode,
      difficulty: session.difficulty,
      completedAt: session.completedAt,
    };
  });
}
