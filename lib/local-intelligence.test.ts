import { describe, expect, it } from "vitest";

import type { Prompt } from "@/data/prompts";
import type { SessionRecord } from "@/lib/persistence/types";

import {
  COVERAGE_WEIGHT,
  createSeededRandom,
  explainScore,
  SEEN_PENALTY,
  selectWithLocalIntelligence,
  selectWithReason,
  weightedSelect,
  type LocalIntelligenceContext,
} from "./local-intelligence";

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

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "s1",
    promptId: "p1",
    mode: "Philosophy",
    difficulty: "Medium",
    prepSeconds: 60,
    speakSeconds: 120,
    startedAt: 1_000,
    completedAt: 2_000,
    ...overrides,
  };
}

function context(overrides: Partial<LocalIntelligenceContext> = {}): LocalIntelligenceContext {
  return {
    seenIds: new Set<string>(),
    sessions: [],
    difficulty: "Medium",
    ...overrides,
  };
}

describe("explainScore — domain coverage", () => {
  it("empty history: no domain has any signal to differentiate on", () => {
    const a = explainScore(prompt({ id: "a", mode: "Philosophy" }), context());
    const b = explainScore(prompt({ id: "b", mode: "History" }), context());
    expect(a.coverage).toBe(b.coverage);
  });

  it("all domains equally unexplored (some history exists, but none in either candidate's domain)", () => {
    const sessions = [session({ mode: "Society & Culture" })];
    const a = explainScore(prompt({ id: "a", mode: "Philosophy" }), context({ sessions }));
    const b = explainScore(prompt({ id: "b", mode: "History" }), context({ sessions }));
    expect(a.coverage).toBe(b.coverage);
  });

  it("an unexplored domain receives a preference over one that's been practiced", () => {
    const sessions = [session({ mode: "History" }), session({ mode: "History" })];
    const unexplored = explainScore(prompt({ id: "a", mode: "Philosophy" }), context({ sessions }));
    const explored = explainScore(prompt({ id: "b", mode: "History" }), context({ sessions }));
    expect(unexplored.coverage).toBeGreaterThan(explored.coverage);
    expect(unexplored.coverage).toBe(COVERAGE_WEIGHT);
  });

  it("a heavily explored domain receives a lower coverage score than a lightly explored one", () => {
    const sessions = [
      ...Array.from({ length: 10 }, () => session({ mode: "History" })),
      session({ mode: "Philosophy" }),
    ];
    const heavy = explainScore(prompt({ id: "a", mode: "History" }), context({ sessions }));
    const light = explainScore(prompt({ id: "b", mode: "Philosophy" }), context({ sessions }));
    expect(heavy.coverage).toBeLessThan(light.coverage);
  });

  it("coverage never exceeds ±COVERAGE_WEIGHT", () => {
    const sessions = Array.from({ length: 50 }, () => session({ mode: "History" }));
    const mostExplored = explainScore(prompt({ mode: "History" }), context({ sessions }));
    const untouched = explainScore(prompt({ mode: "Philosophy" }), context({ sessions }));
    expect(mostExplored.coverage).toBeGreaterThanOrEqual(-COVERAGE_WEIGHT);
    expect(untouched.coverage).toBeLessThanOrEqual(COVERAGE_WEIGHT);
  });
});

describe("explainScore — seen prompts", () => {
  it("a seen prompt receives a strong penalty", () => {
    const seenIds = new Set(["p1"]);
    const seen = explainScore(prompt({ id: "p1" }), context({ seenIds }));
    const unseen = explainScore(prompt({ id: "p2" }), context({ seenIds }));
    expect(seen.seen).toBe(-SEEN_PENALTY);
    expect(unseen.seen).toBe(0);
    expect(seen.total).toBeLessThan(unseen.total);
  });

  it("the seen penalty is strictly larger in magnitude than the coverage signal", () => {
    // "strong penalty" vs coverage's "modest preference" (product spec) —
    // a seen prompt in an unexplored domain should still score below an
    // unseen prompt in a heavily explored one.
    const sessions = Array.from({ length: 20 }, () => session({ mode: "History" }));
    const seenInUnexplored = explainScore(
      prompt({ id: "seen", mode: "Philosophy" }),
      context({ sessions, seenIds: new Set(["seen"]) }),
    );
    const unseenInExplored = explainScore(
      prompt({ id: "unseen", mode: "History" }),
      context({ sessions }),
    );
    expect(seenInUnexplored.total).toBeLessThan(unseenInExplored.total);
  });
});

describe("explainScore — output shape", () => {
  it("total is always exactly coverage + seen", () => {
    const sessions = [session({ mode: "History" })];
    const result = explainScore(
      prompt({ id: "p1", mode: "History" }),
      context({ sessions, seenIds: new Set(["p1"]) }),
    );
    expect(result).toEqual({
      coverage: result.coverage,
      seen: result.seen,
      total: result.coverage + result.seen,
    });
    expect(Object.keys(result).sort()).toEqual(["coverage", "seen", "total"]);
  });
});

describe("weightedSelect — boundaries", () => {
  it("returns null for an empty list", () => {
    expect(weightedSelect([], [])).toBeNull();
  });

  it("always returns the single item, regardless of the random value", () => {
    expect(weightedSelect(["only"], [5], () => 0)).toBe("only");
    expect(weightedSelect(["only"], [5], () => 0.9999)).toBe("only");
  });

  it("random() = 0 selects the first item", () => {
    expect(weightedSelect(["a", "b", "c"], [1, 1, 1], () => 0)).toBe("a");
  });

  it("random() just under 1 selects the last item", () => {
    expect(weightedSelect(["a", "b", "c"], [1, 1, 1], () => 0.999999)).toBe("c");
  });

  it("heavier weight is proportionally more likely across the full [0,1) range", () => {
    // deterministic sweep, not a statistical/flaky test: with weights
    // [3, 1], the [0, 0.75) range of `random()` should land on "a".
    expect(weightedSelect(["a", "b"], [3, 1], () => 0.5)).toBe("a");
    expect(weightedSelect(["a", "b"], [3, 1], () => 0.8)).toBe("b");
  });

  it("never throws or returns undefined across the full boundary sweep", () => {
    const items = ["a", "b", "c", "d"];
    const weights = [0.1, 5, 1, 2];
    for (let r = 0; r < 1; r += 0.01) {
      const result = weightedSelect(items, weights, () => r);
      expect(items).toContain(result);
    }
  });
});

describe("randomness injection", () => {
  it("a fixed injected random() produces a fully deterministic pick", () => {
    const pool = [prompt({ id: "a" }), prompt({ id: "b" }), prompt({ id: "c" })];
    const ctx = context({ random: () => 0.42 });
    const first = selectWithLocalIntelligence(pool, ctx);
    const second = selectWithLocalIntelligence(pool, ctx);
    expect(first?.id).toBe(second?.id);
  });

  it("createSeededRandom is deterministic for a given seed, across separate instances", () => {
    const a = createSeededRandom(1234);
    const b = createSeededRandom(1234);
    const sequenceA = [a(), a(), a()];
    const sequenceB = [b(), b(), b()];
    expect(sequenceA).toEqual(sequenceB);
  });

  it("different seeds produce different sequences", () => {
    const a = createSeededRandom(1);
    const b = createSeededRandom(2);
    expect(a()).not.toBe(b());
  });

  it("every value createSeededRandom produces stays in [0, 1)", () => {
    const rand = createSeededRandom(999);
    for (let i = 0; i < 100; i += 1) {
      const value = rand();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("repeated selection calls with different RNG values can produce different, still-valid prompts", () => {
    const pool = [prompt({ id: "a" }), prompt({ id: "b" }), prompt({ id: "c" }), prompt({ id: "d" })];
    const results = new Set<string | undefined>();
    for (const r of [0, 0.25, 0.5, 0.75, 0.99]) {
      const picked = selectWithLocalIntelligence(pool, context({ random: () => r }));
      expect(picked).not.toBeNull();
      expect(pool.map((p) => p.id)).toContain(picked?.id);
      results.add(picked?.id);
    }
    expect(results.size).toBeGreaterThan(1);
  });
});

describe("selectWithLocalIntelligence — difficulty", () => {
  it("only ever returns a candidate matching the selected difficulty", () => {
    const pool = [
      prompt({ id: "easy", difficulty: "Easy" }),
      prompt({ id: "medium", difficulty: "Medium" }),
      prompt({ id: "hard", difficulty: "Hard" }),
    ];
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const picked = selectWithLocalIntelligence(pool, context({ difficulty: "Medium", random: () => r }));
      expect(picked?.difficulty).toBe("Medium");
    }
  });

  it("returns null when nothing matches the selected difficulty", () => {
    const pool = [prompt({ difficulty: "Easy" }), prompt({ difficulty: "Hard" })];
    expect(selectWithLocalIntelligence(pool, context({ difficulty: "Medium" }))).toBeNull();
  });
});

describe("selectWithLocalIntelligence — edge cases", () => {
  it("returns null for an empty candidate list", () => {
    expect(selectWithLocalIntelligence([], context())).toBeNull();
  });

  it("always returns the single candidate when there's only one", () => {
    const only = prompt({ id: "only" });
    expect(selectWithLocalIntelligence([only], context({ random: () => 0 }))?.id).toBe("only");
    expect(selectWithLocalIntelligence([only], context({ random: () => 0.99 }))?.id).toBe("only");
  });

  it("still returns a prompt when every candidate has already been seen", () => {
    const pool = [prompt({ id: "a" }), prompt({ id: "b" }), prompt({ id: "c" })];
    const seenIds = new Set(pool.map((p) => p.id));
    const picked = selectWithLocalIntelligence(pool, context({ seenIds, random: () => 0.5 }));
    expect(picked).not.toBeNull();
    expect(pool.map((p) => p.id)).toContain(picked?.id);
  });

  it("no candidate is ever eliminated solely by coverage: even the most-explored, already-seen candidate keeps a nonzero weight", () => {
    const sessions = Array.from({ length: 50 }, () => session({ mode: "History" }));
    const worstCase = prompt({ id: "worst", mode: "History" });
    const score = explainScore(worstCase, context({ sessions, seenIds: new Set(["worst"]) }));
    // exp() of any finite number is strictly positive -- confirms the
    // weight this candidate would receive can never reach exactly zero.
    expect(Number.isFinite(score.total)).toBe(true);
    expect(Math.exp(score.total)).toBeGreaterThan(0);
  });
});

describe("Random mode — cross-domain selection", () => {
  it("can select any domain present in a multi-domain candidate pool", () => {
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }),
      prompt({ id: "hist", mode: "History" }),
      prompt({ id: "econ", mode: "Economics & Business" }),
    ];
    const seenDomains = new Set<string>();
    for (const r of [0, 0.1, 0.34, 0.5, 0.67, 0.9, 0.999]) {
      const picked = selectWithLocalIntelligence(pool, context({ random: () => r }));
      if (picked) seenDomains.add(picked.mode);
    }
    expect(seenDomains.size).toBeGreaterThan(1);
  });

  it("gently favors an unexplored domain across a multi-domain pool without making it mandatory", () => {
    const sessions = Array.from({ length: 10 }, () => session({ mode: "History" }));
    const pool = [
      prompt({ id: "hist", mode: "History" }),
      prompt({ id: "phil", mode: "Philosophy" }), // unexplored
    ];
    // random() = 0 always lands on the first (and, since weights are
    // positive, highest-cumulative-share) candidate once sorted by
    // weight share from the start of the cumulative range -- here we
    // just confirm the *unexplored* one is still reachable, and the
    // *explored* one remains reachable too (neither is mandatory).
    const nearZero = selectWithLocalIntelligence(pool, context({ sessions, random: () => 0.01 }));
    const nearOne = selectWithLocalIntelligence(pool, context({ sessions, random: () => 0.99 }));
    expect([nearZero?.mode, nearOne?.mode]).toContain("History");
    expect([nearZero?.mode, nearOne?.mode]).toContain("Philosophy");
  });

  it("never produces a candidate whose mode is the Random meta-option — Prompt.mode is always a real domain by type", () => {
    const pool = [prompt({ mode: "Philosophy" }), prompt({ mode: "History" })];
    const picked = selectWithLocalIntelligence(pool, context({ random: () => 0.5 }));
    expect(picked?.mode).not.toBe("Random");
  });
});

/**
 * selectWithReason() — Practice Context V1's selection-reason
 * derivation. Every scenario below pins the winner deterministically by
 * placing it first in the candidate array and using `random: () => 0`
 * (weightedSelect's own documented behavior: random()=0 always selects
 * the first item — see "weightedSelect — boundaries" above), so each
 * test isolates the *reason* logic from the weighting/sampling logic
 * already covered elsewhere in this file.
 */
describe("selectWithReason — new-domain", () => {
  it("fires when the winner's domain has zero sessions and another domain in the set has some", () => {
    const sessions = [session({ mode: "History" }), session({ mode: "History" })];
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }),
      prompt({ id: "hist", mode: "History" }),
    ];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.prompt?.id).toBe("phil");
    expect(result.selectionReason).toEqual({ kind: "new-domain" });
  });

  it("does not fire when no domain in the set has any history yet (first-ever session) — every candidate is equally new", () => {
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }),
      prompt({ id: "hist", mode: "History" }),
    ];
    // Nothing has ever been practiced: new-domain would be
    // non-differentiating (true of every candidate), so the honest
    // result is no reason at all.
    const result = selectWithReason(pool, context({ sessions: [], random: () => 0 }));
    expect(result.prompt?.id).toBe("phil");
    expect(result.selectionReason).toBeNull();
  });

  it("does not fire for an explicit single-domain pool, even when that domain has zero sessions — coverage is a no-op there", () => {
    const sessions = [session({ mode: "History" }), session({ mode: "History" })];
    const pool = [
      prompt({ id: "phil-a", mode: "Philosophy" }),
      prompt({ id: "phil-b", mode: "Philosophy" }),
    ];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.prompt?.id).toBe("phil-a");
    expect(result.selectionReason).toBeNull();
  });

  it("takes priority over less-practiced when both would otherwise apply", () => {
    const sessions = [session({ mode: "History" }), session({ mode: "History" })];
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }), // zero sessions
      prompt({ id: "hist", mode: "History" }),
    ];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.selectionReason).toEqual({ kind: "new-domain" });
  });
});

describe("selectWithReason — less-practiced", () => {
  it("fires when the winner's domain has some history but strictly less than the most-practiced domain", () => {
    const sessions = [
      session({ mode: "Philosophy" }),
      session({ mode: "Philosophy" }),
      ...Array.from({ length: 5 }, () => session({ mode: "History" })),
    ];
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }),
      prompt({ id: "hist", mode: "History" }),
    ];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.prompt?.id).toBe("phil");
    expect(result.selectionReason).toEqual({ kind: "less-practiced" });
  });

  it("does not fire when the winner's domain is tied for the most-practiced", () => {
    const sessions = [session({ mode: "Philosophy" }), session({ mode: "History" })];
    const pool = [
      prompt({ id: "phil", mode: "Philosophy" }),
      prompt({ id: "hist", mode: "History" }),
    ];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.selectionReason).toBeNull();
  });
});

describe("selectWithReason — no reason vocabulary beyond new-domain/less-practiced", () => {
  it("returns null for an explicit single-domain pool regardless of seen state — there is no 'unseen' fallback", () => {
    // Same shape as an explicit ("History only") domain pick: one
    // domain, so domain-based reasons are structurally suppressed and
    // there is nothing else left in the vocabulary to fall back to.
    const pool = [
      prompt({ id: "h1", mode: "History" }),
      prompt({ id: "h2", mode: "History" }),
      prompt({ id: "h3", mode: "History" }),
    ];
    const result = selectWithReason(pool, context({ seenIds: new Set(), random: () => 0 }));
    expect(result.prompt?.id).toBe("h1");
    expect(result.selectionReason).toBeNull();
  });

  it("returns null when the algorithm is forced to choose an already-seen repeat", () => {
    const pool = [prompt({ id: "a", mode: "Philosophy" }), prompt({ id: "b", mode: "Philosophy" })];
    const result = selectWithReason(
      pool,
      context({ seenIds: new Set(["a", "b"]), random: () => 0 }),
    );
    expect(result.prompt?.id).toBe("a");
    expect(result.selectionReason).toBeNull();
  });

  it("every non-null reason's kind is one of the exact two production values", () => {
    // SelectionReason itself only has two variants at compile time (see
    // its definition in local-intelligence.ts) — this is the runtime
    // companion check, using the real dataset shape rather than
    // asserting against a value ("unseen") that no longer type-checks.
    const pool = [prompt({ id: "phil", mode: "Philosophy" }), prompt({ id: "hist", mode: "History" })];
    const withHistory = selectWithReason(
      pool,
      context({ sessions: [session({ mode: "History" })], random: () => 0 }),
    );
    const fresh = selectWithReason(pool, context({ random: () => 0 }));
    for (const result of [withHistory, fresh]) {
      if (result.selectionReason) {
        expect(["new-domain", "less-practiced"]).toContain(result.selectionReason.kind);
      }
    }
  });
});

describe("selectWithReason — edge cases", () => {
  it("returns a null prompt and null reason for an empty candidate list", () => {
    expect(selectWithReason([], context())).toEqual({ prompt: null, selectionReason: null });
  });

  it("returns a null prompt and null reason when nothing matches the selected difficulty", () => {
    const pool = [prompt({ difficulty: "Easy" })];
    expect(selectWithReason(pool, context({ difficulty: "Hard" }))).toEqual({
      prompt: null,
      selectionReason: null,
    });
  });

  it("never exposes a numeric score on the reason value", () => {
    const sessions = [session({ mode: "History" }), session({ mode: "History" })];
    const pool = [prompt({ id: "phil", mode: "Philosophy" }), prompt({ id: "hist", mode: "History" })];
    const result = selectWithReason(pool, context({ sessions, random: () => 0 }));
    expect(result.selectionReason).toEqual({ kind: "new-domain" });
    expect(Object.keys(result.selectionReason ?? {})).toEqual(["kind"]);
  });
});
