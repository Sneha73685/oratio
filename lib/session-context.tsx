"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";

import type { Difficulty, Mode, Prompt } from "@/data/prompts";
import { ALL_PROMPTS } from "@/data/prompts";
import { getCandidatePool } from "@/lib/prompt-engine";
import { selectWithReason, type SelectionReason } from "@/lib/local-intelligence";
import { DEFAULT_PREP_SECONDS, DEFAULT_SPEAK_SECONDS, DOMAINS } from "@/lib/constants";
import * as persistence from "@/lib/persistence";
import type { PersistenceState, StoredPreferences } from "@/lib/persistence";
import { resolveRecentSessions, type RecentSessionView } from "@/lib/history";

export type ScreenState = "setup" | "topic" | "preparing" | "speaking" | "history";
export type SpeakingPhase = "running" | "complete";

export interface ProgressSummary {
  totalSessions: number;
  domainsExplored: number;
  totalDomains: number;
  /** Only meaningful right after SPEAKING_COMPLETE — whether that session's domain was new. */
  lastSessionWasNewDomain: boolean;
}

/**
 * Read-only snapshot for the History screen — built fresh from
 * persisted state whenever getHistorySnapshot() is called, never kept
 * as live reducer state. See buildHistorySnapshot() below.
 */
export interface HistorySnapshot {
  totalSessions: number;
  domainsExplored: number;
  totalDomains: number;
  recentSessions: RecentSessionView[];
  unexploredDomains: Mode[];
  mostPracticedDomain: Mode | null;
}

export interface SessionState {
  screen: ScreenState;
  mode: Mode | "Random";
  difficulty: Difficulty;
  prepSeconds: number;
  speakSeconds: number;
  currentPrompt: Prompt | null;
  /** When the current topic was generated — the basis for a completed SessionRecord's startedAt. */
  topicGeneratedAt: number | null;
  /** Transient UI-only context for the current topic — never persisted. Cleared alongside currentPrompt. */
  currentSelectionReason: SelectionReason | null;
  shownIds: Set<string>;
  lastPromptId: string | null;
  muted: boolean;
  speakingPhase: SpeakingPhase;
  progress: ProgressSummary;
}

export const initialState: SessionState = {
  screen: "setup",
  mode: "General",
  difficulty: "Medium",
  prepSeconds: DEFAULT_PREP_SECONDS,
  speakSeconds: DEFAULT_SPEAK_SECONDS,
  currentPrompt: null,
  topicGeneratedAt: null,
  currentSelectionReason: null,
  shownIds: new Set(),
  lastPromptId: null,
  muted: false,
  speakingPhase: "running",
  progress: {
    totalSessions: 0,
    domainsExplored: 0,
    totalDomains: DOMAINS.length,
    lastSessionWasNewDomain: false,
  },
};

export type Action =
  | { type: "SET_MODE"; mode: Mode | "Random" }
  | { type: "SET_DIFFICULTY"; difficulty: Difficulty }
  | { type: "SET_PREP_SECONDS"; seconds: number }
  | { type: "SET_SPEAK_SECONDS"; seconds: number }
  | {
      type: "PROMPT_SELECTED";
      prompt: Prompt;
      generatedAt: number;
      selectionReason: SelectionReason | null;
    }
  | { type: "GO_TO_SETUP" }
  | { type: "GO_TO_HISTORY" }
  | { type: "START_PREPARATION" }
  | { type: "START_SPEAKING" }
  | { type: "SPEAKING_COMPLETE"; progress: ProgressSummary }
  | { type: "TOGGLE_MUTE" }
  | { type: "SESSIONS_CLEARED"; progress: ProgressSummary }
  | { type: "ALL_DATA_CLEARED"; progress: ProgressSummary }
  | {
      type: "HYDRATE";
      mode: Mode | "Random";
      difficulty: Difficulty;
      prepSeconds: number;
      speakSeconds: number;
      seenIds: string[];
      progress: ProgressSummary;
    };

/**
 * Exported alongside the other module-level functions below so the
 * persistence integration can be tested as pure functions — reducer
 * transitions in, storage effects out — without rendering React at all.
 */
export function reducer(state: SessionState, action: Action): SessionState {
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
        topicGeneratedAt: action.generatedAt,
        currentSelectionReason: action.selectionReason,
        shownIds,
        lastPromptId: action.prompt.id,
      };
    }
    case "GO_TO_SETUP":
      return {
        ...state,
        screen: "setup",
        currentPrompt: null,
        topicGeneratedAt: null,
        currentSelectionReason: null,
        speakingPhase: "running",
      };
    case "GO_TO_HISTORY":
      return { ...state, screen: "history" };
    case "START_PREPARATION":
      return { ...state, screen: "preparing" };
    case "START_SPEAKING":
      return { ...state, screen: "speaking", speakingPhase: "running" };
    case "SPEAKING_COMPLETE":
      return { ...state, speakingPhase: "complete", progress: action.progress };
    case "TOGGLE_MUTE":
      return { ...state, muted: !state.muted };
    case "SESSIONS_CLEARED":
      return { ...state, progress: action.progress };
    case "ALL_DATA_CLEARED":
      // A full reset: back to Setup with default preferences, an empty
      // shownIds set, and zeroed progress — mirrors initialState exactly,
      // with a fresh Set instance rather than reusing the module-level
      // initialState.shownIds reference.
      return {
        ...initialState,
        shownIds: new Set(),
        progress: action.progress,
      };
    case "HYDRATE":
      return {
        ...state,
        mode: action.mode,
        difficulty: action.difficulty,
        prepSeconds: action.prepSeconds,
        speakSeconds: action.speakSeconds,
        shownIds: new Set([...state.shownIds, ...action.seenIds]),
        progress: action.progress,
      };
    default:
      return state;
  }
}

/** Builds the ProgressSummary shown on Setup and Session Complete from freshly-read persisted state. */
export function computeProgress(
  persisted: PersistenceState,
  lastSessionWasNewDomain = false,
): ProgressSummary {
  const coverage = persistence.getDomainCoverage(persisted);
  return {
    totalSessions: persistence.getTotalSessions(persisted),
    domainsExplored: coverage.exploredCount,
    totalDomains: coverage.totalDomains,
    lastSessionWasNewDomain,
  };
}

/**
 * The exact action the mount effect below dispatches, built from a
 * freshly-read PersistenceState. Extracted so the hydration mapping
 * itself — not just the reducer's handling of it — is directly
 * testable without rendering the provider.
 */
export function buildHydrateAction(persisted: PersistenceState): Action {
  return {
    type: "HYDRATE",
    mode: persisted.preferences.mode,
    difficulty: persisted.preferences.difficulty,
    prepSeconds: persisted.preferences.prepSeconds,
    speakSeconds: persisted.preferences.speakSeconds,
    seenIds: persistence.getAllSeenPromptIds(persisted),
    progress: computeProgress(persisted),
  };
}

export function persistPreferences(updates: Partial<StoredPreferences>) {
  const current = persistence.readState();
  const updated = persistence.updatePreferences(current, updates);
  persistence.writeState(updated);
}

export function persistSeenPrompt(prompt: Prompt, difficulty: Difficulty) {
  const current = persistence.readState();
  const updated = persistence.markPromptSeen(current, prompt.mode, difficulty, prompt.id);
  persistence.writeState(updated);
}

/**
 * Resolves the candidate pool via prompt-engine.ts's existing
 * difficulty/domain/shownIds tiering (unchanged), then picks one via
 * local intelligence's coverage + seen-prompt weighting in place of
 * that tier's plain uniform random pick. `shownIds` is passed as both
 * the tiering input *and* local intelligence's seenIds — the same
 * hydrated-from-persistence set used everywhere else in this file, so
 * there is no second, independent repeat-avoidance system anywhere.
 * Returns null only when the underlying candidate pool is genuinely
 * empty — the same contract selectPrompt() has always had.
 *
 * A thin wrapper over selectTopicWithReason() below, kept for callers
 * that only need the prompt — its own behavior/signature is unchanged
 * by the addition of selection-reason support.
 */
export function selectTopic(
  mode: Mode | "Random",
  difficulty: Difficulty,
  shownIds: Set<string>,
  lastPromptId: string | null,
  /** Defaults to Math.random in production; tests inject a deterministic function. */
  random?: () => number,
): Prompt | null {
  return selectTopicWithReason(mode, difficulty, shownIds, lastPromptId, random).prompt;
}

/**
 * Same selection as selectTopic(), returned together with the
 * transient, factual reason (Practice Context V1) the winning prompt
 * qualifies for — never persisted, never re-derived independently from
 * a second pass over the candidates. See local-intelligence.ts's
 * selectWithReason() for the actual reason logic.
 */
export function selectTopicWithReason(
  mode: Mode | "Random",
  difficulty: Difficulty,
  shownIds: Set<string>,
  lastPromptId: string | null,
  random?: () => number,
): { prompt: Prompt | null; selectionReason: SelectionReason | null } {
  const candidates = getCandidatePool(ALL_PROMPTS, mode, difficulty, shownIds, lastPromptId);
  return selectWithReason(candidates, {
    seenIds: shownIds,
    sessions: persistence.getSessions(persistence.readState()),
    difficulty,
    random,
  });
}

/** Records one completed session and returns the freshly-recomputed progress snapshot. */
export function recordCompletedSession(
  prompt: Prompt,
  prepSeconds: number,
  speakSeconds: number,
  startedAt: number,
): ProgressSummary {
  const before = persistence.readState();
  const wasNewDomain = !persistence.hasCompletedDomain(before, prompt.mode);
  const after = persistence.addCompletedSession(before, {
    promptId: prompt.id,
    mode: prompt.mode,
    difficulty: prompt.difficulty,
    prepSeconds,
    speakSeconds,
    startedAt,
  });
  persistence.writeState(after);
  return computeProgress(after, wasNewDomain);
}

/**
 * Builds the History screen's data fresh from persisted state. Not
 * cached and not mirrored into reducer state — see the History screen
 * for why a live-copied SessionRecord[] in SessionState isn't needed:
 * every dispatch already produces a new `state` reference, which
 * re-renders context consumers and lets a fresh call happen naturally.
 */
export function buildHistorySnapshot(persisted: PersistenceState): HistorySnapshot {
  const coverage = persistence.getDomainCoverage(persisted);
  return {
    totalSessions: persistence.getTotalSessions(persisted),
    domainsExplored: coverage.exploredCount,
    totalDomains: coverage.totalDomains,
    recentSessions: resolveRecentSessions(persistence.getRecentSessions(persisted, 5), ALL_PROMPTS),
    unexploredDomains: persistence.getUnexploredDomains(persisted),
    mostPracticedDomain: persistence.getMostPracticedDomain(persisted),
  };
}

/**
 * Clears completed-session history only. Preferences and seen-prompt
 * memory are untouched — this is a distinct, deliberately narrower
 * action from clearAllLocalData() below.
 */
export function clearSessionHistory(): ProgressSummary {
  const current = persistence.readState();
  const updated = persistence.clearSessions(current);
  persistence.writeState(updated);
  return computeProgress(updated);
}

/** The full local-data reset: preferences, session history, and seen-prompt memory all return to defaults. */
export function clearAllLocalData(): ProgressSummary {
  const defaults = persistence.createDefaultState();
  persistence.writeState(defaults);
  return computeProgress(defaults);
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
  goToHistory: () => void;
  startPreparation: () => void;
  startSpeaking: () => void;
  finishSpeaking: () => void;
  toggleMute: () => void;
  /** Fresh, on-demand read of persisted history data — never cached, never stored in the reducer. */
  getHistorySnapshot: () => HistorySnapshot;
  clearSessionHistory: () => void;
  clearAllLocalData: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => {
    // The static export renders this component once at build time (no
    // localStorage there — readState() safely returns defaults) and
    // again on the client during hydration. Reading persisted state in
    // useReducer's own initializer would make those two renders
    // disagree and produce a hydration mismatch, so hydration happens
    // here instead: after mount, client-only, exactly once.
    dispatch(buildHydrateAction(persistence.readState()));
  }, []);

  const generateTopic = useCallback(() => {
    const { prompt, selectionReason } = selectTopicWithReason(
      state.mode,
      state.difficulty,
      state.shownIds,
      state.lastPromptId,
    );
    if (!prompt) return false;

    const generatedAt = Date.now();
    persistSeenPrompt(prompt, state.difficulty);
    dispatch({ type: "PROMPT_SELECTED", prompt, generatedAt, selectionReason });
    return true;
  }, [state.mode, state.difficulty, state.shownIds, state.lastPromptId]);

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      setMode: (mode) => {
        persistPreferences({ mode });
        dispatch({ type: "SET_MODE", mode });
      },
      setDifficulty: (difficulty) => {
        persistPreferences({ difficulty });
        dispatch({ type: "SET_DIFFICULTY", difficulty });
      },
      setPrepSeconds: (seconds) => {
        persistPreferences({ prepSeconds: seconds });
        dispatch({ type: "SET_PREP_SECONDS", seconds });
      },
      setSpeakSeconds: (seconds) => {
        persistPreferences({ speakSeconds: seconds });
        dispatch({ type: "SET_SPEAK_SECONDS", seconds });
      },
      generateTopic,
      goToSetup: () => dispatch({ type: "GO_TO_SETUP" }),
      goToHistory: () => dispatch({ type: "GO_TO_HISTORY" }),
      startPreparation: () => dispatch({ type: "START_PREPARATION" }),
      startSpeaking: () => dispatch({ type: "START_SPEAKING" }),
      finishSpeaking: () => {
        // A session is only ever recorded here — reaching Session
        // Complete, via either the timer or a manual "Finish Session"
        // click, both of which call this function and nothing else
        // does. Generating a topic and going back to Setup earlier
        // never reaches this path, so it's never persisted as a session.
        const progress =
          state.currentPrompt && state.topicGeneratedAt !== null
            ? recordCompletedSession(
                state.currentPrompt,
                state.prepSeconds,
                state.speakSeconds,
                state.topicGeneratedAt,
              )
            : state.progress;
        dispatch({ type: "SPEAKING_COMPLETE", progress });
      },
      toggleMute: () => dispatch({ type: "TOGGLE_MUTE" }),
      getHistorySnapshot: () => buildHistorySnapshot(persistence.readState()),
      clearSessionHistory: () => {
        const progress = clearSessionHistory();
        dispatch({ type: "SESSIONS_CLEARED", progress });
      },
      clearAllLocalData: () => {
        const progress = clearAllLocalData();
        dispatch({ type: "ALL_DATA_CLEARED", progress });
      },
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
