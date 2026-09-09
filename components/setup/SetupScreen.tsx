"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSessionState } from "@/lib/session-context";
import { formatMemorySignal } from "@/lib/format-progress";
import {
  DOMAINS,
  PREP_BOUNDS,
  PREP_PRESETS,
  SPEAK_BOUNDS,
  SPEAK_PRESETS,
} from "@/lib/constants";
import { DomainIndex } from "./DomainIndex";
import { DifficultySelect } from "./DifficultySelect";
import { DurationSelect } from "./DurationSelect";

function formatSeconds(seconds: number): string {
  if (seconds % 60 === 0) {
    return `${seconds / 60} min`;
  }
  return `${seconds}s`;
}

export function SetupScreen() {
  const {
    state,
    setMode,
    setDifficulty,
    setPrepSeconds,
    setSpeakSeconds,
    generateTopic,
    goToHistory,
  } = useSessionState();
  const [error, setError] = useState<string | null>(null);
  const [showTiming, setShowTiming] = useState(false);

  const handleGenerate = () => {
    const ok = generateTopic();
    setError(
      ok
        ? null
        : "No prompts available yet for this combination — try a different mode or difficulty.",
    );
  };

  return (
    <div className="ml-auto mr-auto flex w-full max-w-[880px] flex-col gap-12 px-6 py-16 sm:py-24 min-[1440px]:ml-[6vw] min-[1440px]:mr-auto min-[1440px]:max-w-[1180px]">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-medium leading-snug sm:text-4xl">
          What do you want to think about?
        </h1>
        <p className="text-sm text-muted">
          Or{" "}
          <button
            type="button"
            aria-pressed={state.mode === "Random"}
            onClick={() => setMode("Random")}
            className={cn(
              "underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm",
              state.mode === "Random"
                ? "text-foreground underline decoration-accent"
                : "underline",
            )}
          >
            surprise me
          </button>
          .
        </p>
        <button
          type="button"
          onClick={goToHistory}
          className="inline-flex min-h-[44px] w-fit items-center rounded-sm text-sm text-muted underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {formatMemorySignal(state.progress)}
        </button>
      </header>

      <DomainIndex domains={DOMAINS} value={state.mode} onChange={setMode} />

      {error && (
        <p role="alert" className="text-sm text-muted">
          {error}
        </p>
      )}

      <footer className="flex flex-col gap-6 border-t border-border pt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-8">
        <DifficultySelect value={state.difficulty} onChange={setDifficulty} />
        <p className="text-sm text-muted">
          {formatSeconds(state.prepSeconds)} prep · {formatSeconds(state.speakSeconds)} speaking
          <button
            type="button"
            aria-expanded={showTiming}
            onClick={() => setShowTiming((v) => !v)}
            className="ml-2 rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {showTiming ? "Done" : "Change"}
          </button>
        </p>

        <Button onClick={handleGenerate} className="self-start sm:self-auto">
          Generate Topic
        </Button>
      </footer>

      {showTiming && (
        <div className="flex flex-col gap-8 border-t border-border pt-8">
          <DurationSelect
            label="Preparation time"
            presets={PREP_PRESETS}
            value={state.prepSeconds}
            onChange={setPrepSeconds}
            min={PREP_BOUNDS.min}
            max={PREP_BOUNDS.max}
          />
          <DurationSelect
            label="Speaking time"
            presets={SPEAK_PRESETS}
            value={state.speakSeconds}
            onChange={setSpeakSeconds}
            min={SPEAK_BOUNDS.min}
            max={SPEAK_BOUNDS.max}
          />
        </div>
      )}
    </div>
  );
}
