import type { Prompt } from "@/data/prompts";
import type { SelectionReason } from "./local-intelligence";
import type { ProgressSummary } from "./session-context";

/**
 * The quiet, editorial memory line on Setup — one metric at most,
 * never a dashboard. A first-time user (0 sessions) sees an invitation
 * instead of a zeroed-out stat.
 */
export function formatMemorySignal(progress: ProgressSummary): string {
  if (progress.totalSessions === 0) {
    return `Start anywhere · ${progress.totalDomains} domains`;
  }
  const sessions = progress.totalSessions === 1 ? "1 session" : `${progress.totalSessions} sessions`;
  return `${sessions} · ${progress.domainsExplored} of ${progress.totalDomains} domains explored`;
}

/**
 * The one restrained line of context on Session Complete. Prefers
 * calling out a first visit to this domain — the more specific, more
 * useful fact — over the plain aggregate count.
 */
export function formatMemoryContext(prompt: Prompt, progress: ProgressSummary): string {
  if (progress.lastSessionWasNewDomain) {
    return `First session in ${prompt.mode}`;
  }
  const sessions = progress.totalSessions === 1 ? "1 session" : `${progress.totalSessions} sessions`;
  const domains =
    progress.domainsExplored === 1 ? "1 domain" : `${progress.domainsExplored} domains`;
  return `${sessions} · ${domains} explored`;
}

/**
 * The only place SelectionReason gets presentation text — keeps prose
 * out of local-intelligence.ts and session-context.tsx, mirroring
 * formatMemorySignal/formatMemoryContext above. Returns null (render
 * nothing) rather than an empty string, consistent with the "no reason"
 * case genuinely meaning silence, not a blank line.
 */
export function formatSelectionReason(reason: SelectionReason | null): string | null {
  if (!reason) return null;
  switch (reason.kind) {
    case "new-domain":
      return "New domain";
    case "less-practiced":
      return "Less practiced";
  }
}
