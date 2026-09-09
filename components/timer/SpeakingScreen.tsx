"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DiscussionPointList } from "@/components/topic/DiscussionPointList";
import { cn } from "@/lib/utils";
import { useSessionState } from "@/lib/session-context";
import { formatMemoryContext } from "@/lib/format-progress";
import { useCountdown } from "@/lib/use-countdown";
import { useChimePlayer } from "./ChimePlayer";
import { CountdownDisplay } from "./CountdownDisplay";

/** Hold on the "time's up" state briefly before advancing, so completion reads as a deliberate beat rather than an instant swap. */
const AUTO_ADVANCE_DELAY_MS = 550;

export function SpeakingScreen() {
  const { state, finishSpeaking, goToSetup, generateTopic } = useSessionState();
  const playChime = useChimePlayer();
  const [titleVisible, setTitleVisible] = useState(false);
  const [showPoints, setShowPoints] = useState(false);
  const advanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleAutoTimeUp = () => {
    playChime();
    advanceTimeoutRef.current = setTimeout(() => {
      finishSpeaking();
    }, AUTO_ADVANCE_DELAY_MS);
  };

  const countdown = useCountdown(state.speakSeconds, handleAutoTimeUp);

  useEffect(() => {
    return () => {
      if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => setTitleVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const handleFinishClick = () => {
    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }
    countdown.pause();
    finishSpeaking();
  };

  const prompt = state.currentPrompt;

  if (state.speakingPhase === "complete") {
    return (
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-10 px-6 py-16 sm:py-24">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-medium">Session complete</h1>
          {prompt && (
            <p className="text-xs uppercase tracking-wide text-muted">
              {prompt.mode} · {prompt.difficulty}
            </p>
          )}
        </div>

        {prompt && <h2 className="text-2xl font-medium leading-snug">{prompt.title}</h2>}

        {prompt && (
          <div>
            <button
              type="button"
              aria-expanded={showPoints}
              onClick={() => setShowPoints((v) => !v)}
              className="rounded-sm text-sm text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {showPoints ? "Hide discussion points" : "Review discussion points"}
            </button>
            {showPoints && (
              <div className="mt-6">
                <DiscussionPointList points={prompt.points} />
              </div>
            )}
          </div>
        )}

        {prompt && (
          <p className="text-sm text-muted">{formatMemoryContext(prompt, state.progress)}</p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button onClick={() => generateTopic()} size="lg">
            Generate Another Topic
          </Button>
          <Button onClick={goToSetup} variant="outline" size="lg">
            Change Settings
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-12 px-6 py-16 text-center sm:py-24">
      {prompt && (
        <p
          className={cn(
            "text-sm text-muted opacity-0 -translate-y-1 transition duration-300 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0",
            titleVisible && "opacity-100 translate-y-0",
          )}
        >
          {prompt.title}
        </p>
      )}

      <CountdownDisplay
        remainingSeconds={countdown.remainingSeconds}
        totalSeconds={state.speakSeconds}
        completeLabel="Time's up"
      />

      <div className="flex flex-col items-center gap-6">
        <Button onClick={handleFinishClick} size="lg">
          Finish Session
        </Button>
        <button
          type="button"
          onClick={goToSetup}
          className="inline-flex min-h-[44px] items-center justify-center rounded-sm px-2 text-sm text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Back to Setup
        </button>
      </div>
    </div>
  );
}
