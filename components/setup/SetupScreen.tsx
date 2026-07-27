"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useSessionState } from "@/lib/session-context";
import {
  PREP_BOUNDS,
  PREP_PRESETS,
  SPEAK_BOUNDS,
  SPEAK_PRESETS,
} from "@/lib/constants";
import { ModeSelect } from "./ModeSelect";
import { DifficultySelect } from "./DifficultySelect";
import { DurationSelect } from "./DurationSelect";

export function SetupScreen() {
  const { state, setMode, setDifficulty, setPrepSeconds, setSpeakSeconds, generateTopic } =
    useSessionState();
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = () => {
    const ok = generateTopic();
    setError(
      ok
        ? null
        : "No prompts available yet for this combination — try a different mode or difficulty.",
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-10 px-6 py-16 sm:py-24">
      <header>
        <h1 className="text-3xl font-medium">Oratio</h1>
        <p className="mt-1 text-muted">Think. Learn. Speak.</p>
      </header>

      <div className="flex flex-col gap-8">
        <ModeSelect value={state.mode} onChange={setMode} />
        <DifficultySelect value={state.difficulty} onChange={setDifficulty} />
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

      {error && (
        <p role="alert" className="text-sm text-muted">
          {error}
        </p>
      )}

      <Button onClick={handleGenerate} size="lg" className="self-start">
        Generate Topic
      </Button>
    </div>
  );
}
