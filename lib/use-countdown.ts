import { useCallback, useEffect, useRef, useState } from "react";

export interface UseCountdownResult {
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  isComplete: boolean;
  pause: () => void;
  resume: () => void;
}

/**
 * Timestamp-based countdown: recomputes remaining time from Date.now() on
 * every tick rather than decrementing a counter, so it stays accurate across
 * backgrounded tabs. Ticks every 250ms, exposed at 1-second resolution.
 */
export function useCountdown(
  durationSeconds: number,
  onComplete: () => void,
): UseCountdownResult {
  const totalMs = durationSeconds * 1000;

  const [remainingMs, setRemainingMs] = useState(totalMs);
  const [isRunning, setIsRunning] = useState(true);
  const [isComplete, setIsComplete] = useState(false);

  const endTimestampRef = useRef<number | null>(null);
  const remainingRef = useRef(totalMs);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  useEffect(() => {
    if (!isRunning || isComplete) return;

    if (endTimestampRef.current === null) {
      endTimestampRef.current = Date.now() + remainingRef.current;
    }

    const tick = () => {
      if (endTimestampRef.current === null) return;
      const remaining = endTimestampRef.current - Date.now();

      if (remaining <= 0) {
        remainingRef.current = 0;
        setRemainingMs(0);
        if (!completedRef.current) {
          completedRef.current = true;
          setIsRunning(false);
          setIsComplete(true);
          onCompleteRef.current();
        }
        return;
      }

      remainingRef.current = remaining;
      setRemainingMs(remaining);
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [isRunning, isComplete]);

  const pause = useCallback(() => {
    if (!isRunning || isComplete) return;
    endTimestampRef.current = null;
    setIsRunning(false);
  }, [isRunning, isComplete]);

  const resume = useCallback(() => {
    if (isRunning || isComplete) return;
    endTimestampRef.current = Date.now() + remainingRef.current;
    setIsRunning(true);
  }, [isRunning, isComplete]);

  return {
    remainingSeconds: Math.max(0, Math.ceil(remainingMs / 1000)),
    totalSeconds: durationSeconds,
    isRunning,
    isComplete,
    pause,
    resume,
  };
}

export function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}
