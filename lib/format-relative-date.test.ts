import { describe, expect, it } from "vitest";

import { formatRelativeDate } from "./format-relative-date";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

describe("formatRelativeDate", () => {
  const now = 1_700_000_000_000;

  it("just now: under a minute", () => {
    expect(formatRelativeDate(now, now)).toBe("just now");
    expect(formatRelativeDate(now, now - 30 * SECOND)).toBe("just now");
  });

  it("minutes", () => {
    expect(formatRelativeDate(now, now - 1 * MINUTE)).toBe("1 minute ago");
    expect(formatRelativeDate(now, now - 5 * MINUTE)).toBe("5 minutes ago");
    expect(formatRelativeDate(now, now - 59 * MINUTE)).toBe("59 minutes ago");
  });

  it("hours", () => {
    expect(formatRelativeDate(now, now - 1 * HOUR)).toBe("1 hour ago");
    expect(formatRelativeDate(now, now - 2 * HOUR)).toBe("2 hours ago");
    expect(formatRelativeDate(now, now - 23 * HOUR)).toBe("23 hours ago");
  });

  it("yesterday: exactly one day", () => {
    expect(formatRelativeDate(now, now - 1 * DAY)).toBe("yesterday");
  });

  it("days", () => {
    expect(formatRelativeDate(now, now - 4 * DAY)).toBe("4 days ago");
    expect(formatRelativeDate(now, now - 6 * DAY)).toBe("6 days ago");
  });

  it("weeks", () => {
    expect(formatRelativeDate(now, now - 1 * WEEK)).toBe("1 week ago");
    expect(formatRelativeDate(now, now - 2 * WEEK)).toBe("2 weeks ago");
    expect(formatRelativeDate(now, now - 4 * WEEK)).toBe("4 weeks ago");
  });

  it("months, once weeks would read past a reasonable range", () => {
    expect(formatRelativeDate(now, now - 35 * DAY)).toBe("1 month ago");
    expect(formatRelativeDate(now, now - 90 * DAY)).toBe("3 months ago");
  });

  it("years", () => {
    expect(formatRelativeDate(now, now - 400 * DAY)).toBe("1 year ago");
    expect(formatRelativeDate(now, now - 800 * DAY)).toBe("2 years ago");
  });

  it("clock skew: a timestamp in the future never reads as negative", () => {
    expect(formatRelativeDate(now, now + 5 * MINUTE)).toBe("just now");
    expect(formatRelativeDate(now, now + 1 * DAY)).toBe("just now");
  });

  it("is a pure function of its two arguments — no reliance on real time", () => {
    const a = formatRelativeDate(2_000_000, 1_000_000);
    const b = formatRelativeDate(2_000_000, 1_000_000);
    expect(a).toBe(b);
  });
});
