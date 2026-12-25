// The transcripts as a plain text file the speaker can correct before anything is
// sent again. Only the "fixed" lines are read back.
import { CORRECTION_MAX_CHARACTERS } from "../settings.ts";
import { tidyLine } from "../core/lines.ts";
import { takeLabel } from "./plan.ts";
import type { Take } from "./plan.ts";

export type SheetTake = { take: Take; heard: string[]; fixed: string[] };

const INTRO = [
  "Correct what was misheard, on the lines that start with \"fixed\". Leave everything else alone.",
  "If a line is already right, don't touch it. Don't improve what you said.",
  "In a translation, fix only what doesn't match what you said.",
];

export function writeSheet(takes: readonly SheetTake[]): string {
  const blocks = takes.map(({ take, heard, fixed }) =>
    [`== ${takeLabel(take)}`, ...heard.flatMap((text, i) => [`heard ${i + 1}: ${text}`, `fixed ${i + 1}: ${fixed[i]}`, ""])].join("\n"),
  );
  return `${[...INTRO, "", ...blocks].join("\n").trimEnd()}\n`;
}

// Returns the fixed text for every take, or what is wrong with the sheet.
export function readSheet(text: string, takes: readonly { take: Take; heard: string[] }[]): { fixed: string[][] | null; problems: string[] } {
  const found = new Map<string, Map<string, string>>();
  const problems: string[] = [];
  let block: Map<string, string> | null = null;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const title = /^== (.+?)\s*$/.exec(line);
    if (title) {
      if (found.has(title[1])) problems.push(`${title[1]} appears twice`);
      found.set(title[1], (block = new Map()));
      continue;
    }
    const entry = /^(heard|fixed) (\d+):(.*)$/.exec(line);
    if (entry && block) {
      const key = `${entry[1]} ${entry[2]}`;
      if (block.has(key)) problems.push(`A "${key}" line appears twice`);
      block.set(key, tidyLine(entry[3]));
    } else if (block && line.trim() !== "") problems.push("There is a line that starts with neither heard nor fixed");
  }
  const fixed = takes.map(({ take, heard }) => {
    const label = takeLabel(take);
    return heard.map((original, i) => {
      const at = `${label}, clip ${i + 1}`;
      const now = found.get(label);
      const text = now?.get(`fixed ${i + 1}`);
      if (now?.get(`heard ${i + 1}`) !== original) problems.push(`${at}: the heard line is missing or was changed`);
      if (text === undefined) problems.push(`${at}: the fixed line is missing`);
      else if (text !== original && [...text].length > CORRECTION_MAX_CHARACTERS) problems.push(`${at}: the fixed line is too long`);
      return text ?? "";
    });
  });
  return { fixed: problems.length === 0 ? fixed : null, problems: [...new Set(problems)] };
}
