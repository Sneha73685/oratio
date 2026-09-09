"use client";

import { Button } from "@/components/ui/button";
import { useSessionState } from "@/lib/session-context";
import { useCountdown } from "@/lib/use-countdown";
import { useChimePlayer } from "./ChimePlayer";
import { CountdownDisplay } from "./CountdownDisplay";

export function PreparingScreen() {
  const { state, startSpeaking, goToSetup } = useSessionState();
  const playChime = useChimePlayer();
  const { remainingSeconds } = useCountdown(state.prepSeconds, playChime);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-12 px-6 py-16 text-center sm:py-24">
      <p className="text-sm text-muted">{state.currentPrompt?.title}</p>

      <CountdownDisplay
        remainingSeconds={remainingSeconds}
        totalSeconds={state.prepSeconds}
        completeLabel="Preparation complete"
      />

      <div className="flex flex-col items-center gap-6">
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
