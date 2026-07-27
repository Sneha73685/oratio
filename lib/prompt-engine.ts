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
