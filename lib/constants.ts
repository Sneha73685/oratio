import type { Mode, Difficulty } from "@/data/prompts";

export const MODES: (Mode | "Random")[] = [
  "General",
  "Philosophy",
  "History",
  "Science & Technology",
  "Ethics & Morality",
  "Psychology & Human Behavior",
  "Society & Culture",
  "Economics & Business",
  "Relationships & Personal Life",
  "Arts, Media & Creativity",
  "Environment & Nature",
  "Future & Speculation",
  "Random",
];

/** The 12 core content domains, derived from MODES with the "Random" meta-option excluded. */
export const DOMAINS: Mode[] = MODES.filter((mode): mode is Mode => mode !== "Random");

export const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];

export interface DurationPreset {
  label: string;
  seconds: number;
}

export const PREP_PRESETS: DurationPreset[] = [
  { label: "30s", seconds: 30 },
  { label: "1 min", seconds: 60 },
  { label: "2 min", seconds: 120 },
  { label: "3 min", seconds: 180 },
];

export const SPEAK_PRESETS: DurationPreset[] = [
  { label: "1 min", seconds: 60 },
  { label: "90s", seconds: 90 },
  { label: "2 min", seconds: 120 },
  { label: "3 min", seconds: 180 },
  { label: "5 min", seconds: 300 },
];

export const PREP_BOUNDS = { min: 5, max: 3600 };
export const SPEAK_BOUNDS = { min: 15, max: 1800 };

export const DEFAULT_PREP_SECONDS = 60;
export const DEFAULT_SPEAK_SECONDS = 120;
