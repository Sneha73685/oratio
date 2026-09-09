import general from "./general.json";
import philosophy from "./philosophy.json";
import scienceTech from "./science-tech-dataset.json";
import ethicsMorality from "./ethics-morality-dataset.json";
import psychologyBehavior from "./psychology-behavior-dataset.json";
import societyCulture from "./society-culture-dataset.json";
import economicsBusiness from "./economics-business-dataset.json";
import relationshipsPersonal from "./relationships-personal-dataset.json";
import artsMediaCreativity from "./arts-media-creativity-dataset.json";
import history from "./history-dataset.json";
import environmentNature from "./environment-nature-dataset.json";
import futureSpeculation from "./future-speculation-dataset.json";

export type Mode =
  | "IELTS"
  | "Interview"
  | "General"
  | "Literature"
  | "Philosophy"
  | "History"
  | "Science"
  | "Technology"
  | "Science & Technology"
  | "Ethics & Morality"
  | "Psychology & Human Behavior"
  | "Society & Culture"
  | "Economics & Business"
  | "Relationships & Personal Life"
  | "Arts, Media & Creativity"
  | "Environment & Nature"
  | "Future & Speculation";

export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Prompt {
  id: string;
  mode: Mode;
  difficulty: Difficulty;
  title: string;
  points: string[];
}

export const ALL_PROMPTS: Prompt[] = [
  ...(general as Prompt[]),
  ...(philosophy as Prompt[]),
  ...(history as Prompt[]),
  ...(scienceTech as Prompt[]),
  ...(ethicsMorality as Prompt[]),
  ...(psychologyBehavior as Prompt[]),
  ...(societyCulture as Prompt[]),
  ...(economicsBusiness as Prompt[]),
  ...(relationshipsPersonal as Prompt[]),
  ...(artsMediaCreativity as Prompt[]),
  ...(environmentNature as Prompt[]),
  ...(futureSpeculation as Prompt[]),
];
