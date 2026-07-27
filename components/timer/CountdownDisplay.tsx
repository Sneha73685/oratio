"use client";

import { useEffect, useRef, useState } from "react";

import { formatMMSS } from "@/lib/use-countdown";

interface CountdownDisplayProps {
  remainingSeconds: number;
  totalSeconds: number;
}

export function CountdownDisplay({ remainingSeconds, totalSeconds }: CountdownDisplayProps) {
  const display = formatMMSS(remainingSeconds);
  const [announced, setAnnounced] = useState(display);
  const lastBucketRef = useRef<number | null>(null);

  useEffect(() => {
    const bucket = Math.floor(remainingSeconds / 30);
    const isDone = remainingSeconds === 0;
    if (lastBucketRef.current === null || lastBucketRef.current !== bucket || isDone) {
      lastBucketRef.current = bucket;
      setAnnounced(display);
    }
  }, [remainingSeconds, display]);

  const progress = totalSeconds > 0 ? Math.max(0, Math.min(1, remainingSeconds / totalSeconds)) : 0;

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <p className="text-6xl tabular-nums sm:text-7xl" aria-hidden="true">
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
    </div>
  );
}
