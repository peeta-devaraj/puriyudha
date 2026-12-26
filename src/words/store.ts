// The translations: which ones there are, whether a language is complete, and what making
// them has cost. One file for each language in public/words. Each translation is kept with
// its English text, so it is used only while the game still says exactly that.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGUAGES } from "../core/languages.ts";
import type { Card } from "../core/types.ts";
import { appendChain, LedgerDamaged, readChain } from "../runner/chain.ts";
import type { Chained, ChainRules } from "../runner/chain.ts";
import { LimitReached } from "../runner/limits.ts";
import type { SpeechLimits } from "../runner/limits.ts";
import { CHAT_PRICE_INR_PER_MILLION_TOKENS, RESERVE_MARGIN } from "../settings.ts";
import { everyText, problemWith } from "./catalogue.ts";

export type Translated = { text: string; by: string };
export type LanguageFile = { note: string; language: string; source: "live" | "fake"; words: Record<string, Translated> };
export type Translation = { words: Record<string, string>; names: Record<string, string[]> };

export const wordPaths = (root: string) => ({
  folder: join(root, "public", "words"),
  file: (id: string) => join(root, "public", "words", `${id}.json`),
  ledger: join(root, "receipts", "languages", "ledger.jsonl"),
  samples: join(root, "dist", "translation-samples.json"),
  stop: join(root, "dist", "languages-stop.txt"), // while this file exists, nothing more is sent
  lock: join(root, "receipts", "run.lock"), // shared by everything that sends in bulk
});
export const readLanguage = (root: string, id: string): LanguageFile | null =>
  existsSync(wordPaths(root).file(id)) ? (JSON.parse(readFileSync(wordPaths(root).file(id), "utf8")) as LanguageFile) : null;

// Only complete languages, so that nobody gets a page in two languages.
export function translations(root: string, deck: readonly Card[], files: readonly string[]): Map<string, Translation> {
  const ready = new Map<string, Translation>();
  if (!existsSync(wordPaths(root).folder)) return ready;
  const texts = everyText(root, deck, files);
  const names = JSON.parse(readFileSync(join(root, "src", "decks", "names.json"), "utf8"));
  for (const { id, script } of LANGUAGES) {
    const kept = readLanguage(root, id)?.words ?? {};
    const words: Record<string, string> = {};
    for (const { english } of texts) {
      const text = Object.hasOwn(kept, english) ? kept[english].text : "";
      if (problemWith(english, text, script) === null) words[english] = text;
    }
    if (Object.keys(words).length === texts.length) ready.set(id, { words, names: names[id] ?? {} });
  }
  return ready;
}

// ---- What it cost ----
// Every attempt counts in full, as much as it could cost at most. When Sarvam says how many
// tokens it took, that counts instead, with the same margin as everywhere.

type Attempt = Chained & { event: "attempt"; language: string; model: string; texts: number; micro_inr: number };
type Counted = Chained & { event: "counted"; attempt: number; tokens_in: number; tokens_out: number; micro_inr: number };
const isAmount = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
const rules: ChainRules<Attempt | Counted> = {
  check: (record, earlier, settled) => {
    const fits = isAmount(record.micro_inr) && (record.event === "attempt" ? typeof record.language === "string"
      : record.event === "counted" && earlier[record.attempt - 1]?.event === "attempt" && !settled.has(record.attempt));
    if (!fits) throw new LedgerDamaged(`line ${record.seq} doesn't fit the ones before it`);
    if (record.event === "counted") settled.add(record.attempt);
  },
  receiptName: /^$/, // the files with the translations stand in for receipts, see below
};
export function spentOnWords(root: string): { attempts: number; microInr: number } {
  const { ledger, folder } = wordPaths(root);
  if (!existsSync(ledger) && existsSync(folder)) throw new LedgerDamaged("it is missing, but translations exist");
  const { records } = readChain(ledger, rules);
  const counted = new Set(records.flatMap((record) => (record.event === "counted" ? [record.attempt] : [])));
  const amounts = records.filter(({ seq }) => !counted.has(seq));
  return { attempts: records.filter(({ event }) => event === "attempt").length, microInr: amounts.reduce((sum, { micro_inr }) => sum + micro_inr, 0) };
}
export function reserveWords(root: string, limits: SpeechLimits, attempt: { language: string; model: string; texts: number; micro_inr: number }, now: number): number {
  const spent = spentOnWords(root);
  if (spent.attempts + 1 > limits.attempts) throw new LimitReached("attempts_in_total");
  if (spent.microInr + attempt.micro_inr > limits.budgetMicroInr) throw new LimitReached("local_budget");
  return appendChain<Attempt | Counted>(wordPaths(root).ledger, { event: "attempt", ...attempt }, now, rules);
}
export function countWords(root: string, attempt: number, tokens: { in: number; out: number }, now: number): void {
  const amount = Math.ceil((tokens.in * CHAT_PRICE_INR_PER_MILLION_TOKENS.in + tokens.out * CHAT_PRICE_INR_PER_MILLION_TOKENS.out) * RESERVE_MARGIN);
  if (tokens.in > 0 && tokens.out > 0) appendChain<Attempt | Counted>(wordPaths(root).ledger, { event: "counted", attempt, tokens_in: tokens.in, tokens_out: tokens.out, micro_inr: amount }, now, rules);
}
