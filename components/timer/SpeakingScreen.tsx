"use client";

import { Button } from "@/components/ui/button";
import { useSessionState } from "@/lib/session-context";
import { useCountdown } from "@/lib/use-countdown";
import { useChimePlayer } from "./ChimePlayer";
import { CountdownDisplay } from "./CountdownDisplay";

export function SpeakingScreen() {
  const { state, finishSpeaking, goToSetup, generateTopic } = useSessionState();
  const playChime = useChimePlayer();

  const handleAutoTimeUp = () => {
    playChime();
    finishSpeaking();
  };

  const countdown = useCountdown(state.speakSeconds, handleAutoTimeUp);

  const handleFinishClick = () => {
    countdown.pause();
    finishSpeaking();
  };

  if (state.speakingPhase === "complete") {
    return (
      <div className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-10 px-6 py-16 text-center sm:py-24">
        <h1 className="text-2xl font-medium">Session complete</h1>
        <p className="text-muted">Time&rsquo;s up.</p>
        <div className="flex flex-col gap-3 sm:flex-row">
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
      <CountdownDisplay remainingSeconds={countdown.remainingSeconds} totalSeconds={state.speakSeconds} />

      <div className="flex flex-col items-center gap-6">
        <Button onClick={handleFinishClick} size="lg">
          Finish Session
        </Button>
        <button
          type="button"
          onClick={goToSetup}
          className="text-sm text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Back to Setup
        </button>
      </div>
    </div>
  );
}
