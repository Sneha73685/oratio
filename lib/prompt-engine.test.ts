import { describe, expect, it } from "vitest";

import type { Prompt } from "@/data/prompts";
import { getCandidatePool, selectPrompt } from "./prompt-engine";

function prompt(overrides: Partial<Prompt> = {}): Prompt {
  return {
    id: "p1",
    mode: "Philosophy",
    difficulty: "Medium",
    title: "title",
    points: ["a", "b", "c", "d"],
    ...overrides,
  };
}

const pool: Prompt[] = [
  prompt({ id: "phil-easy-1", mode: "Philosophy", difficulty: "Easy" }),
  prompt({ id: "phil-medium-1", mode: "Philosophy", difficulty: "Medium" }),
  prompt({ id: "phil-medium-2", mode: "Philosophy", difficulty: "Medium" }),
  prompt({ id: "phil-medium-3", mode: "Philosophy", difficulty: "Medium" }),
  prompt({ id: "hist-medium-1", mode: "History", difficulty: "Medium" }),
  prompt({ id: "hist-hard-1", mode: "History", difficulty: "Hard" }),
];

/**
 * These are baseline regression tests for the pre-existing selectPrompt() —
 * it had none before this slice, and this integration must not change its
 * behavior. getCandidatePool() is tested alongside it since both share the
 * exact same tiering rules; the shared assertions below (difficulty/domain
 * filtering, unseen-preferred, not-last, full-pool fallback) act as the
 * regression net for both.
 */

describe("selectPrompt", () => {
  it("returns null when nothing matches mode/difficulty", () => {
    expect(selectPrompt(pool, "Society & Culture", "Medium", new Set(), null)).toBeNull();
  });

  it("only ever returns a prompt matching the requested difficulty", () => {
    for (let i = 0; i < 20; i += 1) {
      const picked = selectPrompt(pool, "Philosophy", "Medium", new Set(), null);
      expect(picked?.difficulty).toBe("Medium");
    }
  });

  it("only ever returns a prompt matching an explicit domain", () => {
    for (let i = 0; i < 20; i += 1) {
      const picked = selectPrompt(pool, "Philosophy", "Medium", new Set(), null);
      expect(picked?.mode).toBe("Philosophy");
    }
  });

  it("Random draws from any domain at the given difficulty", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const picked = selectPrompt(pool, "Random", "Medium", new Set(), null);
      if (picked) seen.add(picked.mode);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("prefers an unseen prompt when one exists", () => {
    const shownIds = new Set(["phil-medium-1", "phil-medium-2"]);
    for (let i = 0; i < 20; i += 1) {
      const picked = selectPrompt(pool, "Philosophy", "Medium", shownIds, null);
      expect(picked?.id).toBe("phil-medium-3");
    }
  });

  it("falls back to not-the-last-shown once the pool is fully seen", () => {
    const shownIds = new Set(["phil-medium-1", "phil-medium-2", "phil-medium-3"]);
    for (let i = 0; i < 20; i += 1) {
      const picked = selectPrompt(pool, "Philosophy", "Medium", shownIds, "phil-medium-1");
      expect(picked?.id).not.toBe("phil-medium-1");
    }
  });

  it("falls back to the full pool as a last resort", () => {
    const single: Prompt[] = [prompt({ id: "only", mode: "Philosophy", difficulty: "Medium" })];
    const picked = selectPrompt(single, "Philosophy", "Medium", new Set(["only"]), "only");
    expect(picked?.id).toBe("only");
  });
});

describe("getCandidatePool", () => {
  it("returns [] where selectPrompt() would return null", () => {
    expect(getCandidatePool(pool, "Society & Culture", "Medium", new Set(), null)).toEqual([]);
  });

  it("respects difficulty", () => {
    const candidates = getCandidatePool(pool, "Philosophy", "Medium", new Set(), null);
    expect(candidates.every((p) => p.difficulty === "Medium")).toBe(true);
  });

  it("respects an explicit domain", () => {
    const candidates = getCandidatePool(pool, "Philosophy", "Medium", new Set(), null);
    expect(candidates.every((p) => p.mode === "Philosophy")).toBe(true);
  });

  it("Random spans every domain at the given difficulty", () => {
    const candidates = getCandidatePool(pool, "Random", "Medium", new Set(), null);
    const domains = new Set(candidates.map((p) => p.mode));
    expect(domains.has("Philosophy")).toBe(true);
    expect(domains.has("History")).toBe(true);
  });

  it("prefers unseen prompts, matching selectPrompt()'s own tiering", () => {
    const shownIds = new Set(["phil-medium-1", "phil-medium-2"]);
    const candidates = getCandidatePool(pool, "Philosophy", "Medium", shownIds, null);
    expect(candidates).toEqual([prompt({ id: "phil-medium-3", mode: "Philosophy", difficulty: "Medium" })]);
  });

  it("falls back to not-the-last-shown once fully seen", () => {
    const shownIds = new Set(["phil-medium-1", "phil-medium-2", "phil-medium-3"]);
    const candidates = getCandidatePool(pool, "Philosophy", "Medium", shownIds, "phil-medium-1");
    expect(candidates.map((p) => p.id)).toEqual(["phil-medium-2", "phil-medium-3"]);
  });

  it("falls back to the full pool as a last resort", () => {
    const single: Prompt[] = [prompt({ id: "only", mode: "Philosophy", difficulty: "Medium" })];
    const candidates = getCandidatePool(single, "Philosophy", "Medium", new Set(["only"]), "only");
    expect(candidates.map((p) => p.id)).toEqual(["only"]);
  });

  it("is consistent with what selectPrompt() actually draws from, across many draws", () => {
    const shownIds = new Set(["phil-medium-1"]);
    const candidates = getCandidatePool(pool, "Philosophy", "Medium", shownIds, null);
    const candidateIds = new Set(candidates.map((p) => p.id));
    for (let i = 0; i < 30; i += 1) {
      const picked = selectPrompt(pool, "Philosophy", "Medium", shownIds, null);
      expect(picked && candidateIds.has(picked.id)).toBe(true);
    }
  });
});
