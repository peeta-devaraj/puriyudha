// Turns the owner's explanations into the 47 requests of one run.
import { MAX_LINE_CHARACTERS, MAX_LINES, MIN_ENTRY_LINES, PLACEHOLDER, PLANNED_REQUESTS_PER_RUN } from "../config.ts";
import { findForbidden, findNames } from "../core/guard.ts";
import type { Candidate, Card, Entry, EntryKind, Language, Stage } from "../core/types.ts";
import { buildBeliefRequest } from "../sarvam/prism.ts";

// Which language each card's clear explanation is written in. The ta-en ones
// also get an English version, the "pair".
export const TA_EN_CARDS: readonly string[] = [
  "overfitting",
  "data_leakage",
  "precision",
  "recursion",
  "queue",
  "linked_list",
];
const VAGUE_COUNT = 4;

export type PlannedRequest = {
  label: string; // for example "clear:stack" or "vague:2". Never sent.
  kind: "smoke" | EntryKind;
  card_id: string | null;
  language: Language | null;
  stage: Stage;
  lines: string[];
  body: string;
};

export function readEntries(raw: unknown): Entry[] {
  const entries = (raw as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(entries)) throw new Error("The explanations file has no list of entries");
  for (const [i, entry] of entries.entries()) {
    const good =
      entry !== null &&
      typeof entry === "object" &&
      ["clear", "pair", "vague"].includes(entry.kind) &&
      ["en", "ta-en"].includes(entry.language) &&
      (entry.card_id === null || typeof entry.card_id === "string") &&
      Array.isArray(entry.lines) &&
      entry.lines.length > 0 &&
      entry.lines.every((line: unknown) => typeof line === "string");
    if (!good) throw new Error(`Entry ${i + 1} in the explanations file is not in the template's shape`);
  }
  return entries as Entry[];
}

export function entryLabels(entries: readonly Entry[]): string[] {
  let vague = 0;
  return entries.map((entry) => (entry.kind === "vague" ? `vague:${++vague}` : `${entry.kind}:${entry.card_id}`));
}

// Are all 22 slots there, once each? Says nothing about what is written in them.
function slotProblems(entries: readonly Entry[], deck: readonly Card[]): string[] {
  const wanted = [
    ...deck.map((card) => `clear ${card.id} ${TA_EN_CARDS.includes(card.id) ? "ta-en" : "en"}`),
    ...TA_EN_CARDS.map((id) => `pair ${id} en`),
  ].sort();
  const got = entries.filter((e) => e.kind !== "vague").map((e) => `${e.kind} ${e.card_id} ${e.language}`).sort();
  const vague = entries.filter((e) => e.kind === "vague");
  const problems: string[] = [];
  if (wanted.join("|") !== got.join("|")) problems.push("The clear and pair entries do not match the template");
  if (vague.length !== VAGUE_COUNT || vague.some((e) => e.card_id !== null)) {
    problems.push(`There must be ${VAGUE_COUNT} vague entries with no card`);
  }
  return problems;
}

// Why these explanations cannot be sent yet. Never quotes a line.
export function entryProblems(entries: readonly Entry[], deck: readonly Card[]): string[] {
  const problems = slotProblems(entries, deck);
  const labels = entryLabels(entries);
  entries.forEach((entry, i) => {
    const add = (problem: string) => problems.push(`${labels[i]}: ${problem}`);
    if (entry.lines.some((line) => line.toUpperCase().includes(PLACEHOLDER))) return add("not written yet");
    if (entry.lines.length < MIN_ENTRY_LINES || entry.lines.length > MAX_LINES) {
      add(`has ${entry.lines.length} lines, needs ${MIN_ENTRY_LINES} to ${MAX_LINES}`);
    }
    if (entry.lines.some((line) => line.trim() === "")) add("has an empty line");
    if (entry.lines.some((line) => [...line].length > MAX_LINE_CHARACTERS)) {
      add(`has a line over ${MAX_LINE_CHARACTERS} characters`);
    }
    const card = deck.find((c) => c.id === entry.card_id);
    if (card && entry.lines.some((line) => findNames(line, card).length > 0)) add("says its own card's name");
  });
  return problems;
}

// Listed in the receipt for the owner. Nothing is removed because of it, so no
// filtering in this test depends on the secret card.
export function forbiddenWordsUsed(entries: readonly Entry[], deck: readonly Card[]): { entry: string; words: string[] }[] {
  const labels = entryLabels(entries);
  return entries.flatMap((entry, i) => {
    const card = deck.find((c) => c.id === entry.card_id);
    const words = card ? [...new Set(entry.lines.flatMap((line) => findForbidden(line, card)))] : [];
    return words.length > 0 ? [{ entry: labels[i], words }] : [];
  });
}

export function buildPlan(
  entries: readonly Entry[],
  smokeLines: readonly string[],
  candidates: readonly Candidate[],
): PlannedRequest[] {
  const labels = entryLabels(entries);
  const plan: PlannedRequest[] = [];
  const add = (label: string, about: Omit<Entry, "kind" | "lines"> | null, kind: PlannedRequest["kind"], stage: Stage, lines: string[]) =>
    plan.push({
      label,
      kind,
      card_id: about?.card_id ?? null,
      language: about?.language ?? null,
      stage,
      lines,
      body: buildBeliefRequest(lines, candidates), // lines and candidates only: the card stays here
    });

  add("smoke", null, "smoke", "all_lines", [...smokeLines]);
  for (const kind of ["clear", "vague", "pair"] as const) {
    entries.forEach((entry, i) => {
      if (entry.kind !== kind) return;
      if (kind === "clear") {
        add(labels[i], entry, kind, "line_1", entry.lines.slice(0, 1));
        add(labels[i], entry, kind, "lines_1_2", entry.lines.slice(0, 2));
      }
      add(labels[i], entry, kind, "all_lines", [...entry.lines]);
    });
  }
  if (plan.length !== PLANNED_REQUESTS_PER_RUN) {
    throw new Error(`The plan has ${plan.length} requests, not ${PLANNED_REQUESTS_PER_RUN}`);
  }
  return plan;
}
