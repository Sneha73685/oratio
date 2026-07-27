"use client";

import { useCallback, useRef } from "react";

import { useSessionState } from "@/lib/session-context";

type AudioContextConstructor = typeof AudioContext;

/**
 * Synthesizes a short sine-wave chime via the Web Audio API. When muted,
 * the audio graph is never created — not just silenced — so no work
 * (or browser audio-permission prompt) happens at all.
 */
export function useChimePlayer(): () => void {
  const { state } = useSessionState();
  const muted = state.muted;

  const audioContextRef = useRef<AudioContext | null>(null);

  return useCallback(() => {
    if (muted) return;
    if (typeof window === "undefined") return;

    const Ctor: AudioContextConstructor | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextConstructor })
        .webkitAudioContext;
    if (!Ctor) return;

    const ctx = audioContextRef.current ?? new Ctor();
    audioContextRef.current = ctx;

    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = 660;

    const now = ctx.currentTime;
    const duration = 0.5;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.3, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscillator.connect(gain);
    gain.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
  }, [muted]);
}
