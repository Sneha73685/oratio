"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { DiscussionPointList } from "@/components/topic/DiscussionPointList";
import { useSessionState } from "@/lib/session-context";
import { useCountdown } from "@/lib/use-countdown";
import { useChimePlayer } from "./ChimePlayer";
import { CountdownDisplay } from "./CountdownDisplay";

export function PreparingScreen() {
  const { state, startSpeaking, goToSetup } = useSessionState();
  const playChime = useChimePlayer();
  const { remainingSeconds } = useCountdown(state.prepSeconds, playChime);
  const prompt = state.currentPrompt;

  // Topic is often scrolled to reach "Start Preparation"; without this, the countdown opens above the fold on mobile.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-10 px-6 py-16 sm:py-24">
      <CountdownDisplay
        remainingSeconds={remainingSeconds}
        totalSeconds={state.prepSeconds}
        completeLabel="Preparation complete"
        variant="compact"
      />

      {prompt && (
        <>
          <h1 className="text-3xl font-medium leading-snug sm:text-4xl">{prompt.title}</h1>
          <DiscussionPointList points={prompt.points} quiet />
        </>
      )}

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
        <Button onClick={startSpeaking} size="lg">
          Start Speaking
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
