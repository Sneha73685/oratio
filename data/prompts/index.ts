import ielts from "./ielts.json";
import interview from "./interview.json";
import general from "./general.json";
import literature from "./literature.json";
import philosophy from "./philosophy.json";
import history from "./history.json";
import science from "./science.json";
import technology from "./technology.json";

export type Mode =
  | "IELTS"
  | "Interview"
  | "General"
  | "Literature"
  | "Philosophy"
  | "History"
  | "Science"
  | "Technology";

export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Prompt {
  id: string;
  mode: Mode;
  difficulty: Difficulty;
  title: string;
  points: string[];
}

export const ALL_PROMPTS: Prompt[] = [
  ...(ielts as Prompt[]),
  ...(interview as Prompt[]),
  ...(general as Prompt[]),
  ...(literature as Prompt[]),
  ...(philosophy as Prompt[]),
  ...(history as Prompt[]),
  ...(science as Prompt[]),
  ...(technology as Prompt[]),
];
