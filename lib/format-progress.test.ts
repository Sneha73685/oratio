import { describe, expect, it } from "vitest";

import type { Prompt } from "@/data/prompts";
import type { ProgressSummary } from "./session-context";
import { formatMemoryContext, formatMemorySignal } from "./format-progress";

function progress(overrides: Partial<ProgressSummary> = {}): ProgressSummary {
  return {
    totalSessions: 0,
    domainsExplored: 0,
    totalDomains: 12,
    lastSessionWasNewDomain: false,
    ...overrides,
  };
}

function prompt(overrides: Partial<Prompt> = {}): Prompt {
  return {
    id: "p1",
    mode: "Environment & Nature",
    difficulty: "Medium",
    title: "title",
    points: ["a", "b", "c", "d"],
    ...overrides,
  };
}

describe("formatMemorySignal — Setup screen", () => {
  it("first-time user: an invitation, not a zeroed-out stat", () => {
    expect(formatMemorySignal(progress({ totalSessions: 0, domainsExplored: 0 }))).toBe(
      "Start anywhere · 12 domains",
    );
  });

  it("returning user: sessions and domain coverage", () => {
    expect(formatMemorySignal(progress({ totalSessions: 23, domainsExplored: 8 }))).toBe(
      "23 sessions · 8 of 12 domains explored",
    );
  });

  it("singular session is worded correctly", () => {
    expect(formatMemorySignal(progress({ totalSessions: 1, domainsExplored: 1 }))).toBe(
      "1 session · 1 of 12 domains explored",
    );
  });

  it("never mentions gamified language", () => {
    const text = formatMemorySignal(progress({ totalSessions: 23, domainsExplored: 8 }));
    expect(text.toLowerCase()).not.toMatch(/\b(streak|badge|achievement|xp|level|points)\b/);
  });
});

describe("formatMemoryContext — Session Complete", () => {
  it("a first session in a domain is called out specifically", () => {
    const text = formatMemoryContext(
      prompt({ mode: "Environment & Nature" }),
      progress({ totalSessions: 1, domainsExplored: 1, lastSessionWasNewDomain: true }),
    );
    expect(text).toBe("First session in Environment & Nature");
  });

  it("falls back to the aggregate once the domain isn't new", () => {
    const text = formatMemoryContext(
      prompt({ mode: "Environment & Nature" }),
      progress({ totalSessions: 4, domainsExplored: 3, lastSessionWasNewDomain: false }),
    );
    expect(text).toBe("4 sessions · 3 domains explored");
  });

  it("singular domain is worded correctly in the aggregate form", () => {
    const text = formatMemoryContext(
      prompt(),
      progress({ totalSessions: 4, domainsExplored: 1, lastSessionWasNewDomain: false }),
    );
    expect(text).toBe("4 sessions · 1 domain explored");
  });

  it("only ever states one metric, never both at once", () => {
    const text = formatMemoryContext(
      prompt(),
      progress({ totalSessions: 4, domainsExplored: 3, lastSessionWasNewDomain: true }),
    );
    expect(text.split("·")).toHaveLength(1);
  });
});
