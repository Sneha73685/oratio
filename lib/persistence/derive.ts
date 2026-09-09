import type { Difficulty, Mode } from "@/data/prompts";
import { DOMAINS } from "@/lib/constants";

import { getSeenPromptIds } from "./seenPrompts";
import type { PersistenceState, SessionRecord } from "./types";

/**
 * Every metric here is computed from state.sessions / state.seenPrompts
 * on every call — nothing is cached or stored as a running counter, so
 * there is no way for a derived number to drift from the raw log.
 */

export function getTotalSessions(state: PersistenceState): number {
  return state.sessions.length;
}

/** Sum of each session's *configured* speaking duration — nothing measures actual speech. */
export function getTotalSpeakingSeconds(state: PersistenceState): number {
  return state.sessions.reduce((total, session) => total + session.speakSeconds, 0);
}

export function getUniquePromptsCompleted(state: PersistenceState): number {
  return new Set(state.sessions.map((session) => session.promptId)).size;
}

export interface DomainCoverage {
  exploredCount: number;
  totalDomains: number;
  exploredDomains: Mode[];
}

export function getDomainCoverage(state: PersistenceState): DomainCoverage {
  const explored = new Set(state.sessions.map((session) => session.mode));
  const exploredDomains = DOMAINS.filter((domain) => explored.has(domain));
  return {
    exploredCount: exploredDomains.length,
    totalDomains: DOMAINS.length,
    exploredDomains,
  };
}

export function getDifficultyDistribution(state: PersistenceState): Record<Difficulty, number> {
  const distribution: Record<Difficulty, number> = { Easy: 0, Medium: 0, Hard: 0 };
  for (const session of state.sessions) {
    distribution[session.difficulty] += 1;
  }
  return distribution;
}

/** Most recently completed sessions first, capped at `limit`. */
export function getRecentSessions(state: PersistenceState, limit = 5): SessionRecord[] {
  return [...state.sessions].sort((a, b) => b.completedAt - a.completedAt).slice(0, limit);
}

export function hasCompletedDomain(state: PersistenceState, mode: Mode): boolean {
  return state.sessions.some((session) => session.mode === mode);
}

/** Domains with zero completed sessions, in the canonical DOMAINS order. */
export function getUnexploredDomains(state: PersistenceState): Mode[] {
  const explored = new Set(state.sessions.map((session) => session.mode));
  return DOMAINS.filter((domain) => !explored.has(domain));
}

/** Delegates to seenPrompts.ts's canonical bucket lookup rather than re-reading state.seenPrompts directly. */
export function hasSeenPrompt(
  state: PersistenceState,
  mode: Mode,
  difficulty: Difficulty,
  promptId: string,
): boolean {
  return getSeenPromptIds(state, mode, difficulty).includes(promptId);
}
