import type { Difficulty, Mode, Prompt } from "@/data/prompts";

export function selectPrompt(
  allPrompts: Prompt[],
  mode: Mode | "Random",
  difficulty: Difficulty,
  shownIds: Set<string>,
  lastPromptId: string | null,
): Prompt | null {
  const pool = allPrompts.filter(
    (p) => (mode === "Random" || p.mode === mode) && p.difficulty === difficulty,
  );

  if (pool.length === 0) {
    return null;
  }

  const unseen = pool.filter((p) => !shownIds.has(p.id));

  let candidates = unseen.length > 0 ? unseen : pool.filter((p) => p.id !== lastPromptId);

  if (candidates.length === 0) {
    candidates = pool;
  }

  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index];
}

/**
 * Resolves the same tiered candidate set selectPrompt() computes
 * internally — mode/difficulty filtering, then prefer-unseen, then
 * not-the-last-shown, then the full pool — without making the final
 * random pick. selectPrompt() is left untouched by this addition; this
 * is the seam a caller (lib/local-intelligence.ts, via
 * lib/session-context.tsx) plugs a smarter final pick into, in place of
 * the plain uniform `Math.random()` selectPrompt() itself still uses
 * for anyone who only needs that simpler behavior.
 *
 * Returns [] where selectPrompt() would return null (mode/difficulty
 * has no matching prompts at all) — an empty candidate list is the
 * more natural "nothing found" signal for an array-returning function.
 */
export function getCandidatePool(
  allPrompts: Prompt[],
  mode: Mode | "Random",
  difficulty: Difficulty,
  shownIds: Set<string>,
  lastPromptId: string | null,
): Prompt[] {
  const pool = allPrompts.filter(
    (p) => (mode === "Random" || p.mode === mode) && p.difficulty === difficulty,
  );

  if (pool.length === 0) {
    return [];
  }

  const unseen = pool.filter((p) => !shownIds.has(p.id));

  let candidates = unseen.length > 0 ? unseen : pool.filter((p) => p.id !== lastPromptId);

  if (candidates.length === 0) {
    candidates = pool;
  }

  return candidates;
}
