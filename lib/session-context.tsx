"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";

import type { Difficulty, Mode, Prompt } from "@/data/prompts";
import { ALL_PROMPTS } from "@/data/prompts";
import { selectPrompt } from "@/lib/prompt-engine";
import { DEFAULT_PREP_SECONDS, DEFAULT_SPEAK_SECONDS } from "@/lib/constants";

export type ScreenState = "setup" | "topic" | "preparing" | "speaking";
export type SpeakingPhase = "running" | "complete";

export interface SessionState {
  screen: ScreenState;
  mode: Mode | "Random";
  difficulty: Difficulty;
  prepSeconds: number;
  speakSeconds: number;
  currentPrompt: Prompt | null;
  shownIds: Set<string>;
  lastPromptId: string | null;
  muted: boolean;
  speakingPhase: SpeakingPhase;
}

const initialState: SessionState = {
  screen: "setup",
  mode: "General",
  difficulty: "Medium",
  prepSeconds: DEFAULT_PREP_SECONDS,
  speakSeconds: DEFAULT_SPEAK_SECONDS,
  currentPrompt: null,
  shownIds: new Set(),
  lastPromptId: null,
  muted: false,
  speakingPhase: "running",
};

type Action =
  | { type: "SET_MODE"; mode: Mode | "Random" }
  | { type: "SET_DIFFICULTY"; difficulty: Difficulty }
  | { type: "SET_PREP_SECONDS"; seconds: number }
  | { type: "SET_SPEAK_SECONDS"; seconds: number }
  | { type: "PROMPT_SELECTED"; prompt: Prompt }
  | { type: "GO_TO_SETUP" }
  | { type: "START_PREPARATION" }
  | { type: "START_SPEAKING" }
  | { type: "SPEAKING_COMPLETE" }
  | { type: "TOGGLE_MUTE" };

function reducer(state: SessionState, action: Action): SessionState {
  switch (action.type) {
    case "SET_MODE":
      return { ...state, mode: action.mode };
    case "SET_DIFFICULTY":
      return { ...state, difficulty: action.difficulty };
    case "SET_PREP_SECONDS":
      return { ...state, prepSeconds: action.seconds };
    case "SET_SPEAK_SECONDS":
      return { ...state, speakSeconds: action.seconds };
    case "PROMPT_SELECTED": {
      const shownIds = new Set(state.shownIds);
      shownIds.add(action.prompt.id);
      return {
        ...state,
        screen: "topic",
        currentPrompt: action.prompt,
        shownIds,
        lastPromptId: action.prompt.id,
      };
    }
    case "GO_TO_SETUP":
      return {
        ...state,
        screen: "setup",
        currentPrompt: null,
        speakingPhase: "running",
      };
    case "START_PREPARATION":
      return { ...state, screen: "preparing" };
    case "START_SPEAKING":
      return { ...state, screen: "speaking", speakingPhase: "running" };
    case "SPEAKING_COMPLETE":
      return { ...state, speakingPhase: "complete" };
    case "TOGGLE_MUTE":
      return { ...state, muted: !state.muted };
    default:
      return state;
  }
}

interface SessionContextValue {
  state: SessionState;
  setMode: (mode: Mode | "Random") => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setPrepSeconds: (seconds: number) => void;
  setSpeakSeconds: (seconds: number) => void;
  /** Runs the prompt-selection algorithm; returns false (no state change) if the pool is empty. */
  generateTopic: () => boolean;
  goToSetup: () => void;
  startPreparation: () => void;
  startSpeaking: () => void;
  finishSpeaking: () => void;
  toggleMute: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const generateTopic = useCallback(() => {
    const prompt = selectPrompt(
      ALL_PROMPTS,
      state.mode,
      state.difficulty,
      state.shownIds,
      state.lastPromptId,
    );
    if (!prompt) return false;
    dispatch({ type: "PROMPT_SELECTED", prompt });
    return true;
  }, [state.mode, state.difficulty, state.shownIds, state.lastPromptId]);

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      setMode: (mode) => dispatch({ type: "SET_MODE", mode }),
      setDifficulty: (difficulty) => dispatch({ type: "SET_DIFFICULTY", difficulty }),
      setPrepSeconds: (seconds) => dispatch({ type: "SET_PREP_SECONDS", seconds }),
      setSpeakSeconds: (seconds) => dispatch({ type: "SET_SPEAK_SECONDS", seconds }),
      generateTopic,
      goToSetup: () => dispatch({ type: "GO_TO_SETUP" }),
      startPreparation: () => dispatch({ type: "START_PREPARATION" }),
      startSpeaking: () => dispatch({ type: "START_SPEAKING" }),
      finishSpeaking: () => dispatch({ type: "SPEAKING_COMPLETE" }),
      toggleMute: () => dispatch({ type: "TOGGLE_MUTE" }),
    }),
    [state, generateTopic],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSessionState(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSessionState must be used within a SessionStateProvider");
  }
  return ctx;
}
