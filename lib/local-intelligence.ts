import type { Difficulty, Mode, Prompt } from "@/data/prompts";
import { DOMAINS } from "@/lib/constants";
import type { SessionRecord } from "@/lib/persistence/types";

/**
 * A pure, framework-independent topic-selection layer sitting on top of
 * — not inside — lib/prompt-engine.ts's selectPrompt(). It answers a
 * narrower question than selectPrompt() does: given a pool of
 * candidates that already match the user's chosen difficulty,
 * *intelligently randomly* rather than *uniformly randomly* pick one,
 * gently favoring domains and prompts the user has explored less.
 *
 * "Gently" is the operative word (see the product principle: Oratio
 * should feel intelligently random, not algorithmically forced). Every
 * signal here is a soft nudge to a selection *weight*, never a hard
 * filter and never a guarantee — the existing shownIds/last-prompt
 * fallback chain in selectPrompt() stays the authoritative repeat
 * avoidance; this module only complements it.
 *
 * This module is not wired into the live app yet. It consumes plain
 * data (Prompt[], a seen-id set, a session-record list, a difficulty)
 * and returns plain data — no React, no localStorage, no UI, no
 * network. See the file's test suite for how a future caller would use it.
 */

/** How strongly an unexplored/heavily-explored domain nudges selection, in either direction. */
export const COVERAGE_WEIGHT = 1;

/** How strongly an already-seen prompt is discouraged. Larger than COVERAGE_WEIGHT on purpose — "strong penalty" per the product spec, coverage is only a "modest preference." */
export const SEEN_PENALTY = 3;

/** Defensive clamp so a future extra signal can never push a weight toward 0 or Infinity. */
const MAX_ABS_SCORE = 10;

export interface CandidateScoreBreakdown {
  /** In [-COVERAGE_WEIGHT, +COVERAGE_WEIGHT]. Positive for an under-explored domain, negative for an over-explored one, relative to the other domains in `context.domains`. */
  coverage: number;
  /** 0 if unseen, -SEEN_PENALTY if `candidate.id` is in `context.seenIds`. */
  seen: number;
  /** coverage + seen — the score weightedSelect() actually turns into a selection weight. */
  total: number;
}

export interface LocalIntelligenceContext {
  /** Every prompt id already seen, across every mode/difficulty bucket — the same semantics as selectPrompt()'s shownIds. */
  seenIds: ReadonlySet<string>;
  /** Completed session history (lib/persistence's SessionRecord), used only to compute domain coverage. */
  sessions: readonly SessionRecord[];
  /** The difficulty already chosen. selectWithLocalIntelligence() filters candidates to this; explainScore() assumes the candidate already matches it. */
  difficulty: Difficulty;
  /**
   * The full set of domains coverage is computed relative to. Defaults
   * to the 12 active domains. Because every candidate in a
   * single-domain pool shares the same coverage score, this signal is
   * a no-op for a direct ("History only") pool and only becomes
   * differentiating for a multi-domain ("Random") pool — no
   * mode/Random-specific branching is needed anywhere in this module.
   */
  domains?: readonly Mode[];
  /** Source of randomness, called with no arguments and expected to return a value in [0, 1). Defaults to Math.random; inject a fixed or seeded function for deterministic tests. */
  random?: () => number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Counts completed sessions per domain, restricted to `domains` (any session in a domain outside that set is ignored). */
function countSessionsByDomain(
  sessions: readonly SessionRecord[],
  domains: readonly Mode[],
): Map<Mode, number> {
  const counts = new Map<Mode, number>(domains.map((domain) => [domain, 0]));
  for (const session of sessions) {
    if (counts.has(session.mode)) {
      counts.set(session.mode, (counts.get(session.mode) ?? 0) + 1);
    }
  }
  return counts;
}

function scoreCandidate(
  candidate: Prompt,
  seenIds: ReadonlySet<string>,
  domainCounts: ReadonlyMap<Mode, number>,
  maxDomainCount: number,
): CandidateScoreBreakdown {
  const domainCount = domainCounts.get(candidate.mode) ?? 0;
  // relativeExploration is 0 for an unexplored domain and 1 for whichever
  // domain has the *most* completed sessions among `domains` — when
  // nothing has been explored anywhere (maxDomainCount === 0) it's 0 for
  // everyone uniformly, which has no differentiating effect on selection
  // (an equal additive shift to every candidate's score doesn't change
  // the relative weights weightedSelect() derives from them).
  const relativeExploration = maxDomainCount === 0 ? 0 : domainCount / maxDomainCount;
  const coverage = COVERAGE_WEIGHT * (1 - 2 * relativeExploration);
  const seen = seenIds.has(candidate.id) ? -SEEN_PENALTY : 0;
  return { coverage, seen, total: coverage + seen };
}

/**
 * Explains why a candidate would receive the selection weight it does —
 * for tests and future product/debug surfaces, not the live UI yet.
 */
export function explainScore(
  candidate: Prompt,
  context: LocalIntelligenceContext,
): CandidateScoreBreakdown {
  const domains = context.domains ?? DOMAINS;
  const domainCounts = countSessionsByDomain(context.sessions, domains);
  const maxDomainCount = Math.max(0, ...domainCounts.values());
  return scoreCandidate(candidate, context.seenIds, domainCounts, maxDomainCount);
}

/**
 * Converts an additive score into a strictly positive selection weight
 * via an exponential (softmax-style) transform: bounded, monotonic, and
 * — critically — never zero for any finite score, so no candidate can
 * ever be mathematically eliminated by scoring alone.
 */
function scoreToWeight(total: number): number {
  return Math.exp(clamp(total, -MAX_ABS_SCORE, MAX_ABS_SCORE));
}

/**
 * Draws one item using cumulative weights and a single uniform sample —
 * the standard, correct way to do weighted random selection (unlike the
 * common `array.sort(() => Math.random() - 0.5)` anti-pattern, which
 * neither respects weights nor shuffles uniformly). Deterministic for a
 * deterministic `random`. Returns null only for an empty `items`.
 */
export function weightedSelect<T>(
  items: readonly T[],
  weights: readonly number[],
  random: () => number = Math.random,
): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0];

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(totalWeight > 0)) {
    // Defensively unreachable in practice — scoreToWeight() is always >0
    // for finite input — but a selection helper should never throw or
    // silently misbehave if it ever is reached some other way.
    const index = Math.floor(random() * items.length);
    return items[clamp(index, 0, items.length - 1)];
  }

  let remaining = random() * totalWeight;
  for (let i = 0; i < items.length; i += 1) {
    remaining -= weights[i];
    if (remaining < 0) return items[i];
  }
  return items[items.length - 1]; // floating-point rounding safety net
}

/**
 * The main entry point: scores every candidate that matches
 * `context.difficulty` and weighted-randomly picks one. Candidates of
 * the wrong difficulty are filtered out entirely (never merely
 * down-weighted) — difficulty is a hard boundary, coverage and
 * seen-ness are soft nudges. Returns null only when no candidate
 * matches the difficulty, mirroring selectPrompt()'s empty-pool
 * contract.
 */
export function selectWithLocalIntelligence(
  candidates: readonly Prompt[],
  context: LocalIntelligenceContext,
): Prompt | null {
  const pool = candidates.filter((candidate) => candidate.difficulty === context.difficulty);
  if (pool.length === 0) return null;

  const domains = context.domains ?? DOMAINS;
  const domainCounts = countSessionsByDomain(context.sessions, domains);
  const maxDomainCount = Math.max(0, ...domainCounts.values());

  const weights = pool.map(
    (candidate) => scoreToWeight(
      scoreCandidate(candidate, context.seenIds, domainCounts, maxDomainCount).total,
    ),
  );

  return weightedSelect(pool, weights, context.random ?? Math.random);
}

/**
 * A tiny, dependency-free seeded PRNG (mulberry32), returning values in
 * [0, 1). Not cryptographically secure — not needed here. Exists so
 * tests (and any future reproducible-selection need) have a real
 * seeded generator to inject via `LocalIntelligenceContext.random`,
 * rather than only a bare injection point.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
