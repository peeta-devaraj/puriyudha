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
import { clipSlots } from "./plan.ts";

export type Stage = "hear" | "corrected";
// What a speech test is made of. Fixed by the first request, for every stage after it.
export type Binding = {
  words: Provenance;
  fingerprint: string; // the settings and the deck
  clip_sha256s: string[]; // the cleaned sound of every clip, in the planned order
  script_sha256?: string; // what computer voices read out. People have no script
};
export type StageIdentity = Binding & { data_settings_checked: string };
export type SpeechEvent =
  | ({ type: "stage_start"; stage: Stage } & StageIdentity)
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

const SHA256 = /^[0-9a-f]{64}$/;
const isBinding = (b: Binding) =>
  Object.hasOwn(PROVENANCE_NOTES, b.words) && SHA256.test(b.fingerprint) &&
  Array.isArray(b.clip_sha256s) && b.clip_sha256s.length === clipSlots().length && b.clip_sha256s.every((sha) => SHA256.test(sha)) &&
  (b.script_sha256 === undefined || SHA256.test(b.script_sha256));

// The binding the first request was sent under. Before that, anything may still change.
function boundBy(records: readonly SpeechRecord[]): Binding | null {
  const first = records.findIndex((r) => r.type === "reserve");
  return first === -1 ? null : (records.slice(0, first).findLast((r) => r.type === "stage_start") as (SpeechRecord & Binding) | undefined) ?? null;
}

function bindingProblems(bound: Binding | null, now: Binding): string[] {
  if (bound === null) return [];
  const problems: string[] = [];
  if (now.words !== bound.words) problems.push(`Earlier speech requests declared ${bound.words}. SPEECH_WORDS must stay the same`);
  if (now.fingerprint !== bound.fingerprint) problems.push("The speech settings or the deck changed after the first request was sent. Put them back as they were");
  if (now.script_sha256 !== bound.script_sha256) problems.push("The lines the computer voices read changed after the first request was sent. Put them back as they were");
  const changed = clipSlots().filter((_, i) => now.clip_sha256s[i] !== bound.clip_sha256s[i]).map(({ name }) => name);
  if (changed.length > 0) problems.push(`These recordings changed after the first request was sent: ${changed.join(", ")}. Put the original ones back`);
  return problems;
}

const isAmount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

function check(record: SpeechRecord, earlier: readonly SpeechRecord[], settled: Set<number>): void {
  const bad = (what: string) => new LedgerDamaged(`line ${earlier.length + 1} ${what}`);
  if (record.stage !== "hear" && record.stage !== "corrected") throw bad("has no valid stage");
  if (record.type !== "stage_start" && !earlier.some((r) => r.type === "stage_start" && r.stage === record.stage)) {
    throw bad("belongs to a stage that never started");
  }
  switch (record.type) {
    case "stage_start":
      if (!isBinding(record)) throw bad("does not say what the stage was made of");
      if (bindingProblems(boundBy(earlier), record).length > 0) throw bad("mixes in other recordings, settings or words");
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

export type SpeechSummary = { attempts: number; microInr: number; overruns: number; bound: Binding | null };

export function summariseSpeech(path: string): SpeechSummary {
  const amounts = new Map<number, number>();
  const { records } = readChain(path, RULES);
  const summary: SpeechSummary = { attempts: 0, microInr: 0, overruns: 0, bound: boundBy(records) };
  for (const record of records) {
    if (record.type === "reserve") {
      summary.attempts++;
      amounts.set(record.seq, record.micro_inr);
    } else if (record.type === "settle") {
      if (record.micro_inr > amounts.get(record.reservation)!) summary.overruns++;
      amounts.set(record.reservation, record.micro_inr);
    }
  }
  summary.microInr = [...amounts.values()].reduce((a, b) => a + b, 0);
  return summary;
}

// Why this ledger can't go on with these recordings, settings and words. Empty when it can.
export function continuationProblems(path: string, now: Binding): string[] {
  try {
    const { bound, overruns } = summariseSpeech(path);
    const overran = "An earlier reply used more than was reserved for it. The local limit can no longer be trusted";
    return [...bindingProblems(bound, now), ...(overruns > 0 ? [overran] : [])];
  } catch (error) {
    return [(error as Error).message];
  }
}

// Written before the first reservation of a stage. A changed set never gets a line.
export function startStage(path: string, stage: Stage, identity: StageIdentity, now: number): void {
  const [problem] = bindingProblems(summariseSpeech(path).bound, identity);
  if (problem !== undefined) throw new Error(problem);
  appendSpeechEvent(path, { type: "stage_start", stage, ...identity }, now);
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
