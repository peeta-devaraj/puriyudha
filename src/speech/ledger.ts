// The speech test's own spending record, separate from the belief test's. Audio is
// reserved by the second and stays reserved, because the reply reports no usage.
import {
  LOCAL_LIMIT_NOTE,
  MICRO_INR,
  PRICE_INR_PER_AUDIO_MINUTE,
  PROVENANCE_NOTES,
  RESERVE_MARGIN,
  SPEECH_MAX_ATTEMPTS,
  SPEECH_MAX_BUDGET_INR,
} from "../settings.ts";
import type { Provenance, RunStatus } from "../core/types.ts";
import { appendChain, LedgerDamaged, readChain } from "../runner/chain.ts";
import type { Chained, ChainRules } from "../runner/chain.ts";
import { costMicroInr, LimitReached, reservationMicroInr } from "../runner/ledger.ts";

export type Stage = "hear" | "corrected";
export type SpeechEvent =
  | { type: "stage_start"; stage: Stage; words: Provenance; data_settings_checked: string; fingerprint: string }
  | { type: "reserve"; stage: Stage; call: "hear"; seconds: number; micro_inr: number }
  | { type: "reserve"; stage: Stage; call: "decide"; body_bytes: number; micro_inr: number }
  | { type: "settle"; stage: Stage; reservation: number; input_tokens: number; micro_inr: number }
  | { type: "stage_end"; stage: Stage; status: RunStatus };
type SpeechRecord = SpeechEvent & Chained;

export type SpeechLimits = { attempts: number; budgetMicroInr: number };
export const SPEECH_LIMITS: SpeechLimits = { attempts: SPEECH_MAX_ATTEMPTS, budgetMicroInr: SPEECH_MAX_BUDGET_INR * MICRO_INR };
export const SPEECH_LIMIT_NOTE = LOCAL_LIMIT_NOTE.replace("request sizes", "audio seconds, request sizes");

export const audioMicroInr = (seconds: number) =>
  Math.ceil((Math.ceil(seconds) * PRICE_INR_PER_AUDIO_MINUTE * RESERVE_MARGIN * MICRO_INR) / 60 - 1e-6);

const isAmount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

function check(record: SpeechRecord, earlier: readonly SpeechRecord[], settled: Set<number>): void {
  const bad = (what: string) => new LedgerDamaged(`line ${earlier.length + 1} ${what}`);
  if (record.stage !== "hear" && record.stage !== "corrected") throw bad("has no valid stage");
  if (record.type !== "stage_start" && !earlier.some((r) => r.type === "stage_start" && r.stage === record.stage)) {
    throw bad("belongs to a stage that never started");
  }
  switch (record.type) {
    case "stage_start":
      if (!Object.hasOwn(PROVENANCE_NOTES, record.words) || !/^[0-9a-f]{64}$/.test(record.fingerprint)) throw bad("does not say what the stage was made of");
      return;
    case "reserve": {
      const size = record.call === "hear" ? record.seconds : record.call === "decide" ? record.body_bytes : -1;
      if (!(size > 0) || !Number.isFinite(size) || !isAmount(record.micro_inr)) throw bad("is not a valid reservation");
      return;
    }
    case "settle": {
      const target = earlier[record.reservation - 1];
      if (target?.type !== "reserve" || target.call !== "decide" || target.stage !== record.stage || settled.has(record.reservation)) {
        throw bad("settles nothing");
      }
      if (!isAmount(record.input_tokens) || !isAmount(record.micro_inr)) throw bad("has bad amounts");
      settled.add(record.reservation);
      return;
    }
    case "stage_end":
      if (record.status !== "complete" && record.status !== "incomplete") throw bad("has a bad status");
      return;
    default:
      throw bad("is of an unknown type");
  }
}

const RULES: ChainRules<SpeechRecord> = { check, receiptName: /^speech-(hear|corrected)-.*\.json$/ };
export const appendSpeechEvent = (path: string, event: SpeechEvent, now: number) => appendChain(path, event, now, RULES);

export type SpeechSummary = { attempts: number; microInr: number; overruns: number; words: Provenance | null };

export function summariseSpeech(path: string): SpeechSummary {
  const amounts = new Map<number, number>();
  const summary: SpeechSummary = { attempts: 0, microInr: 0, overruns: 0, words: null };
  let declared: Provenance | null = null;
  for (const record of readChain(path, RULES).records) {
    if (record.type === "stage_start") declared = record.words;
    else if (record.type === "reserve") {
      summary.attempts++;
      summary.words = declared; // binding once something was sent under it
      amounts.set(record.seq, record.micro_inr);
    } else if (record.type === "settle") {
      if (record.micro_inr > amounts.get(record.reservation)!) summary.overruns++;
      amounts.set(record.reservation, record.micro_inr);
    }
  }
  summary.microInr = [...amounts.values()].reduce((a, b) => a + b, 0);
  return summary;
}

export type SpeechCall = { call: "hear"; seconds: number } | { call: "decide"; body_bytes: number };
export const speechAmount = (call: SpeechCall) =>
  call.call === "hear" ? audioMicroInr(call.seconds) : reservationMicroInr(call.body_bytes);

export function reserveSpeech(path: string, stage: Stage, call: SpeechCall, limits: SpeechLimits, now: number): number {
  const spent = summariseSpeech(path);
  const micro_inr = speechAmount(call);
  if (spent.attempts + 1 > limits.attempts) throw new LimitReached("attempts_in_total");
  if (spent.microInr + micro_inr > limits.budgetMicroInr) throw new LimitReached("local_budget");
  return appendSpeechEvent(path, { type: "reserve", stage, ...call, micro_inr }, now);
}

export function settleSpeech(path: string, stage: Stage, reservation: number, inputTokens: number, now: number): void {
  const micro_inr = costMicroInr(inputTokens);
  appendSpeechEvent(path, { type: "settle", stage, reservation, input_tokens: inputTokens, micro_inr }, now);
}
