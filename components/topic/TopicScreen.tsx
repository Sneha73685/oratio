"use client";

import { Button } from "@/components/ui/button";
import { useSessionState } from "@/lib/session-context";
import { formatSelectionReason } from "@/lib/format-progress";
import { DiscussionPointList } from "./DiscussionPointList";

export function TopicScreen() {
  const { state, generateTopic, goToSetup, startPreparation } = useSessionState();
  const prompt = state.currentPrompt;

  if (!prompt) return null;

  const reasonText = formatSelectionReason(state.currentSelectionReason);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-10 px-6 py-16 sm:py-24">
      <p className="text-xs uppercase tracking-wide text-muted">
        {prompt.mode} · {prompt.difficulty}
        {reasonText ? ` · ${reasonText}` : ""}
      </p>

      <h1 className="text-3xl font-medium leading-snug sm:text-4xl">{prompt.title}</h1>

      <DiscussionPointList points={prompt.points} />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button onClick={startPreparation} size="lg">
          Start Preparation
        </Button>
        <Button onClick={() => generateTopic()} variant="outline" size="lg">
          New Topic
        </Button>
        <Button onClick={goToSetup} variant="ghost" size="lg">
          Change Settings
        </Button>
      </div>
    </div>
  );
}
