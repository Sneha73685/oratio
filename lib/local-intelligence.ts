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
 * This module consumes plain data (Prompt[], a seen-id set, a
 * session-record list, a difficulty) and returns plain data — no React,
 * no localStorage, no UI, no network. lib/session-context.tsx's
 * selectTopic()/selectTopicWithReason() are the live callers.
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

/** Shared by selectWithLocalIntelligence() and selectWithReason() so both draw from the exact same pool/domain-count numbers. */
function resolveSelectionPool(
  candidates: readonly Prompt[],
  context: LocalIntelligenceContext,
): {
  pool: Prompt[];
  domainCounts: ReadonlyMap<Mode, number>;
  maxDomainCount: number;
} {
  const pool = candidates.filter((candidate) => candidate.difficulty === context.difficulty);
  const domains = context.domains ?? DOMAINS;
  const domainCounts = countSessionsByDomain(context.sessions, domains);
  const maxDomainCount = Math.max(0, ...domainCounts.values());
  return { pool, domainCounts, maxDomainCount };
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
  const { pool, domainCounts, maxDomainCount } = resolveSelectionPool(candidates, context);
  if (pool.length === 0) return null;

  const weights = pool.map(
    (candidate) => scoreToWeight(
      scoreCandidate(candidate, context.seenIds, domainCounts, maxDomainCount).total,
    ),
  );

  return weightedSelect(pool, weights, context.random ?? Math.random);
}

/**
 * A factual, non-evaluative reason the winning candidate can honestly
 * be attributed, for Practice Context V1 (see TopicScreen). Every
 * variant maps to a fact the scoring above already computed for this
 * exact draw — never a number, never a claim about the person.
 *
 * There is deliberately no "unseen" variant: getCandidatePool()'s own
 * "prefer unseen" tiering means the pool this module ever actually
 * scores is always either entirely unseen (while any unseen prompt
 * remains) or entirely seen (once that tier is exhausted) — never a
 * genuine mix. An "unseen" reason derived from that pool would never
 * be reachable through real application usage, so it isn't part of the
 * user-facing vocabulary. (See local-intelligence.test.ts and
 * session-context.test.ts for the coverage that led here — this isn't
 * a gap, it's a decision.)
 *
 * Priority when both are true: new-domain, then less-practiced — the
 * rarer/stronger fact wins rather than concatenating both into a mini
 * dashboard line.
 */
export type SelectionReason = { kind: "new-domain" } | { kind: "less-practiced" };

export interface SelectionResult {
  prompt: Prompt | null;
  selectionReason: SelectionReason | null;
}

/**
 * Derives a reason from the same domainCounts/maxDomainCount/pool
 * scoreCandidate() draws its weights from — never a separate
 * recomputation, and never a signal the algorithm doesn't already use
 * (no recency, no numeric scores exposed).
 *
 * Both reasons only fire when the pool actually spans more than one
 * domain: in a single-domain pool (an explicit domain choice) every
 * candidate shares the same domain count, so the fact is true of the
 * whole pool uniformly and played no role in which prompt won —
 * exactly the "coverage is a no-op for a direct pool" case documented
 * above. The same non-differentiating guard applies to new-domain when
 * *no* domain in the configured set has any history yet
 * (maxDomainCount === 0): every candidate would be "new," so the fact
 * carries no selection significance either.
 */
function deriveSelectionReason(
  candidate: Prompt,
  pool: readonly Prompt[],
  domainCounts: ReadonlyMap<Mode, number>,
  maxDomainCount: number,
): SelectionReason | null {
  const spansMultipleDomains = new Set(pool.map((item) => item.mode)).size > 1;
  const domainCount = domainCounts.get(candidate.mode) ?? 0;

  if (spansMultipleDomains && maxDomainCount > 0 && domainCount === 0) {
    return { kind: "new-domain" };
  }
  if (spansMultipleDomains && domainCount > 0 && domainCount < maxDomainCount) {
    return { kind: "less-practiced" };
  }
  return null;
}

/**
 * Same weighted draw as selectWithLocalIntelligence(), returned
 * together with the reason the winner qualifies for — the smallest way
 * to satisfy "return the reason alongside the prompt" without running
 * selection twice or re-deriving the domain/seen signals independently
 * after the fact. selectWithLocalIntelligence() itself is untouched and
 * kept for callers/tests that only need the prompt.
 */
export function selectWithReason(
  candidates: readonly Prompt[],
  context: LocalIntelligenceContext,
): SelectionResult {
  const { pool, domainCounts, maxDomainCount } = resolveSelectionPool(candidates, context);
  if (pool.length === 0) return { prompt: null, selectionReason: null };

  const weights = pool.map(
    (candidate) => scoreToWeight(
      scoreCandidate(candidate, context.seenIds, domainCounts, maxDomainCount).total,
    ),
  );

  const prompt = weightedSelect(pool, weights, context.random ?? Math.random);
  if (!prompt) return { prompt: null, selectionReason: null };

  const selectionReason = deriveSelectionReason(prompt, pool, domainCounts, maxDomainCount);
  return { prompt, selectionReason };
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
