"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { formatMMSS } from "@/lib/use-countdown";

interface CountdownDisplayProps {
  remainingSeconds: number;
  totalSeconds: number;
  /** Shown once the countdown reaches zero, as a brief visible acknowledgment that the phase ended. */
  completeLabel?: string;
  /** "compact" is smaller and left-aligned, for screens where the countdown must stay subordinate to other primary content. */
  variant?: "default" | "compact";
}

export function CountdownDisplay({
  remainingSeconds,
  totalSeconds,
  completeLabel,
  variant = "default",
}: CountdownDisplayProps) {
  const compact = variant === "compact";
  const display = formatMMSS(remainingSeconds);
  const [announced, setAnnounced] = useState(display);
  const lastBucketRef = useRef<number | null>(null);
  const isComplete = remainingSeconds === 0;
  const [labelVisible, setLabelVisible] = useState(false);

  useEffect(() => {
    const bucket = Math.floor(remainingSeconds / 30);
    const isDone = remainingSeconds === 0;
    if (lastBucketRef.current === null || lastBucketRef.current !== bucket || isDone) {
      lastBucketRef.current = bucket;
      setAnnounced(display);
    }
  }, [remainingSeconds, display]);

  useEffect(() => {
    if (!isComplete) return;
    const id = requestAnimationFrame(() => setLabelVisible(true));
    return () => cancelAnimationFrame(id);
  }, [isComplete]);

  const progress = totalSeconds > 0 ? Math.max(0, Math.min(1, remainingSeconds / totalSeconds)) : 0;

  return (
    <div className={cn("flex w-full flex-col gap-4", compact ? "items-start" : "items-center")}>
      <p
        className={cn("tabular-nums", compact ? "text-2xl sm:text-3xl" : "text-6xl sm:text-7xl")}
        aria-hidden="true"
      >
        {display}
      </p>
      <span className="sr-only" aria-live="polite">
        {announced} remaining
      </span>
      <div className="h-px w-full max-w-xs bg-border">
        <div
          className="h-px bg-accent transition-[width] duration-200 ease-linear"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      {completeLabel && isComplete && (
        <p
          aria-hidden="true"
          className={cn(
            "text-xs uppercase tracking-wide text-muted opacity-0 transition-opacity duration-300 ease-out motion-reduce:transition-none motion-reduce:opacity-100",
            labelVisible && "opacity-100",
          )}
        >
          {completeLabel}
        </p>
      )}
    </div>
  );
}
