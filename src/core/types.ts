// Shared shapes. Types only: nothing here exists when the program runs.

export type Card = {
  id: string;
  name_en: string;
  name_ta: string;
  variants: string[];
  group: string;
  forbidden: string[];
  listener_description: string;
  key_points: string[];
  source_url: string;
  description_approved: boolean;
  key_points_approved: boolean;
};

// The only two card fields that may ever reach the listener.
export type Candidate = {
  id: string;
  listener_description: string;
};

export type Probabilities = Readonly<Record<string, number>>;

export type Language = "en" | "ta-en";
export type EntryKind = "clear" | "pair" | "vague";
export type Stage = "line_1" | "lines_1_2" | "all_lines";

// Who wrote the explanations. If AI wrote, translated or edited any line, the whole
// set is AI-assisted.
export type Provenance = "human-authored" | "ai-assisted-development";

// One of the 22 explanations. `group` is only a label for the vague ones.
export type Entry = {
  card_id: string | null;
  language: Language;
  kind: EntryKind;
  group?: string;
  lines: string[];
};

export type RunNumber = 1 | 2;
export type RunStatus = "complete" | "incomplete";
