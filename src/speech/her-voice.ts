// The recordings of her lines: which ones there are, and what making them has cost.
// They are ordinary files in public/voice. clips.json beside them says which voice spoke
// which words, so a recording is used only while it still says what her bubble says.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { everyClip } from "../core/doll.ts";
import type { Card } from "../core/types.ts";
import { appendChain, LedgerDamaged, readChain } from "../runner/chain.ts";
import type { Chained, ChainRules } from "../runner/chain.ts";
import { LimitReached } from "../runner/limits.ts";
import type { SpeechLimits } from "../runner/limits.ts";
import { MICRO_INR, PRICE_INR_PER_1000_CHARACTERS, RESERVE_MARGIN } from "../settings.ts";

export type Recorded = { text: string; voice: string; sha256: string; made_at: string };
export type Recordings = { note: string; model: string; source: "live" | "fake"; clips: Record<string, Recorded> };

export const voicePaths = (root: string) => ({
  folder: join(root, "public", "voice"),
  list: join(root, "public", "voice", "clips.json"),
  ledger: join(root, "receipts", "her-voice", "ledger.jsonl"),
  samples: join(root, "dist", "voice-samples"),
  lock: join(root, "receipts", "run.lock"), // shared by everything that sends in bulk
});
export const hashOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export const readRecordings = (root: string): Recordings | null => {
  const { list } = voicePaths(root);
  return existsSync(list) ? (JSON.parse(readFileSync(list, "utf8")) as Recordings) : null;
};

// Every recording that is whole and still says her line. With `voice`, only that voice's.
export function herVoice(root: string, deck: readonly Card[], voice?: string): Map<string, Buffer> {
  const found = new Map<string, Buffer>();
  const recorded = readRecordings(root)?.clips ?? {};
  for (const { clip, text } of everyClip(deck)) {
    const entry = Object.hasOwn(recorded, clip) ? recorded[clip] : undefined;
    const path = join(voicePaths(root).folder, `${clip}.mp3`);
    if (entry?.text !== text || (voice !== undefined && entry.voice !== voice) || !existsSync(path)) continue;
    const bytes = readFileSync(path);
    if (hashOf(bytes) === entry.sha256) found.set(clip, bytes);
  }
  return found;
}

// ---- What it cost. Every attempt counts in full, whatever came of it. ----

export const speakMicroInr = (text: string) => Math.ceil(([...text].length * PRICE_INR_PER_1000_CHARACTERS * RESERVE_MARGIN * MICRO_INR) / 1_000 - 1e-6);

type Attempt = Chained & { event: "attempt"; clip: string; voice: string; characters: number; micro_inr: number };
const rules: ChainRules<Attempt> = {
  check: (record) => {
    const fits = record.event === "attempt" && typeof record.clip === "string" && Number.isSafeInteger(record.micro_inr) && record.micro_inr > 0;
    if (!fits) throw new LedgerDamaged(`line ${record.seq} is not an attempt`);
  },
  receiptName: /^$/, // the list of recordings stands in for receipts, see below
};
export function spentOnVoice(root: string): { attempts: number; microInr: number } {
  const { ledger } = voicePaths(root);
  if (!existsSync(ledger) && readRecordings(root) !== null) throw new LedgerDamaged("it is missing, but recordings exist");
  const { records } = readChain(ledger, rules);
  return { attempts: records.length, microInr: records.reduce((sum, record) => sum + record.micro_inr, 0) };
}
export function reserveAttempt(root: string, limits: SpeechLimits, { clip, voice, text }: { clip: string; voice: string; text: string }, now: number): void {
  const spent = spentOnVoice(root);
  const micro_inr = speakMicroInr(text);
  if (spent.attempts + 1 > limits.attempts) throw new LimitReached("attempts_in_total");
  if (spent.microInr + micro_inr > limits.budgetMicroInr) throw new LimitReached("local_budget");
  appendChain<Attempt>(voicePaths(root).ledger, { event: "attempt", clip, voice, characters: [...text].length, micro_inr }, now, rules);
}
