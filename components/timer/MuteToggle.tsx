"use client";

import { Button } from "@/components/ui/button";
import { useSessionState } from "@/lib/session-context";

export function MuteToggle() {
  const { state, toggleMute } = useSessionState();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={toggleMute}
      aria-pressed={state.muted}
      aria-label={state.muted ? "Unmute chime" : "Mute chime"}
    >
      {state.muted ? "Muted" : "Sound On"}
    </Button>
  );
}
