// Sends one stage of the speech test, in order, and stops early when it should.
// Stage "hear": every clip through Saaras, then each raw take through Prism.
// Stage "corrected": only the takes whose words were changed, through Prism again.
import { MAX_ERRORS_IN_A_ROW, MIN_GAP_MS, STOP_STATUSES } from "../settings.ts";
import type { Candidate, Card, RunStatus } from "../core/types.ts";
import { LedgerDamaged } from "../runner/chain.ts";
import { costMicroInr, LimitReached } from "../runner/ledger.ts";
import { buildBeliefRequest, callPrism, RequestRefused } from "../sarvam/prism.ts";
import { ProviderError } from "../sarvam/transport.ts";
import type { CallOptions } from "../sarvam/transport.ts";
import { appendSpeechEvent, reserveSpeech, settleSpeech, speechAmount, startStage, summariseSpeech } from "./ledger.ts";
import type { SpeechCall, SpeechLimits, Stage, StageIdentity } from "./ledger.ts";
import { hearJobs, linesOfTake, takes } from "./plan.ts";
import type { Take, TakeLines } from "./plan.ts";
import { buildHearForm, callSaaras } from "./saaras.ts";
import { findDecided, findHeard, sha256 } from "./store.ts";
import type { Store } from "./store.ts";
import type { Clip } from "./wav.ts";

export type Clips = ReadonlyMap<string, Clip>; // by slot name

export type CallRecord = {
  call: "hear" | "decide";
  attempts: number;
  latency_ms: number | null;
  error: { kind: string; reason: string | null; status: number | null; request_id: string | null } | null;
  overrun: { input_tokens: number; reserved_micro_inr: number; measured_micro_inr: number } | null;
};

export type StageInput = {
  stage: Stage;
  clips: Clips;
  store: Store;
  save: () => void; // after every answer, so that nothing paid for is lost
  fixed: string[][] | null; // corrected texts by take, for the corrected stage
  deck: readonly Card[];
  candidates: readonly Candidate[];
  identity: StageIdentity;
  key: string;
  limits: SpeechLimits;
  ledgerPath: string;
  hearTimeoutMs: number;
  decideTimeoutMs: number;
  fetchImpl: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  clock: () => number;
  now: () => number;
  shouldStop?: () => boolean;
};
export type StageOutput = { calls: CallRecord[]; status: RunStatus; stopReason: string | null };

// The raw transcripts of a take, clip by clip. Null for a clip that was not heard yet.
export function heardTexts(take: Take, clips: Clips, store: Store, mode = take.mode): (string | null)[] {
  return hearJobs()
    .filter((job) => job.slot.concept === take.concept && job.slot.language === take.language && job.mode === mode)
    .map(({ slot }) => {
      const clip = clips.get(slot.name);
      return (clip && findHeard(store, sha256(clip.audio), mode)?.transcript) ?? null;
    });
}

// The lines a take would send. Null while a transcript is missing.
export function takeLines(take: Take, texts: readonly (string | null)[], said: readonly (string | null)[], deck: readonly Card[]): TakeLines | null {
  if ([...texts, ...said].some((text) => text === null)) return null;
  return linesOfTake(take, texts as string[], said as string[], deck);
}

export const rawLines = (take: Take, clips: Clips, store: Store, deck: readonly Card[]) =>
  takeLines(take, heardTexts(take, clips, store), heardTexts(take, clips, store, take.mode === "translate" ? "codemix" : take.mode), deck);

export function fixedLines(take: Take, fixed: readonly string[][], deck: readonly Card[]): TakeLines | null {
  const all = takes();
  const index = (mode: Take["mode"]) => all.findIndex((t) => t.concept === take.concept && t.language === take.language && t.mode === mode);
  return takeLines(take, fixed[index(take.mode)], fixed[index(take.mode === "translate" ? "codemix" : take.mode)], deck);
}

// What she would be sent. Null when the lines are more than one request may hold: then
// nothing is sent, because a shortened explanation would be judged as if it were whole.
export function requestFor(lines: readonly string[], candidates: readonly Candidate[]): string | null {
  try {
    return buildBeliefRequest(lines, candidates);
  } catch (error) {
    if (error instanceof RequestRefused) return null;
    throw error;
  }
}

function describe(error: unknown): NonNullable<CallRecord["error"]> {
  if (error instanceof ProviderError) {
    return { kind: error.kind, reason: error.reason, status: error.status, request_id: error.requestId };
  }
  const refused = error instanceof LimitReached || error instanceof LedgerDamaged;
  const reason = error instanceof LimitReached ? error.limit : error instanceof Error ? error.name : "unknown";
  return { kind: refused ? "refused" : "internal", reason, status: null, request_id: null };
}

function reasonToStop(error: unknown, errorsInARow: number): string | null {
  if (error instanceof LimitReached) return `limit: ${error.limit}`;
  if (error instanceof LedgerDamaged) return "the ledger cannot be trusted";
  if (!(error instanceof ProviderError)) return "internal error";
  if (error.seatBudgetExhausted) return "seat budget exhausted";
  if (error.status !== null && STOP_STATUSES.includes(error.status)) return `status ${error.status}`;
  return errorsInARow >= MAX_ERRORS_IN_A_ROW ? `${MAX_ERRORS_IN_A_ROW} errors in a row` : null;
}

export async function executeStage(input: StageInput): Promise<StageOutput> {
  const { stage, store, clips, deck, candidates, ledgerPath, limits, clock, now } = input;
  const calls: CallRecord[] = [];
  let stopReason: string | null = null;
  let errorsInARow = 0;
  let lastStart: number | null = null;

  startStage(ledgerPath, stage, input.identity, now());

  // One request: pace it, reserve it, send it, and keep whatever usage came back.
  async function send(cost: SpeechCall, timeoutMs: number, perform: (options: CallOptions) => Promise<{ latencyMs: number; inputTokens: number | null }>) {
    if (input.shouldStop?.()) stopReason = "stopped by the owner";
    if (stopReason !== null) return;
    const record: CallRecord = { call: cost.call, attempts: 0, latency_ms: null, error: null, overrun: null };
    calls.push(record);
    let reservation = 0;
    let inputTokens: number | null = null;
    let answered = false;
    try {
      const result = await perform({
        fetchImpl: input.fetchImpl,
        key: input.key,
        timeoutMs,
        sleep: input.sleep,
        random: input.random,
        clock,
        beforeAttempt: async () => {
          const wait = lastStart === null ? 0 : lastStart + MIN_GAP_MS - clock();
          if (wait > 0) await input.sleep(Math.ceil(wait));
          reservation = reserveSpeech(ledgerPath, stage, cost, limits, now());
          record.attempts++;
          lastStart = clock();
        },
      });
      record.latency_ms = Math.round(result.latencyMs);
      inputTokens = result.inputTokens;
      answered = true;
      errorsInARow = 0;
    } catch (error) {
      record.error = describe(error);
      stopReason = reasonToStop(error, ++errorsInARow);
      if (error instanceof ProviderError) inputTokens = error.inputTokens;
    }
    if (cost.call !== "decide" || inputTokens === null) return;
    try {
      const [reserved, measured] = [speechAmount(cost), costMicroInr(inputTokens)];
      if (answered || measured > reserved) settleSpeech(ledgerPath, stage, reservation, inputTokens, now());
      if (measured > reserved) {
        record.overrun = { input_tokens: inputTokens, reserved_micro_inr: reserved, measured_micro_inr: measured };
        const overLimit = summariseSpeech(ledgerPath).microInr > limits.budgetMicroInr;
        stopReason = `measured usage passed ${overLimit ? "the approved local limit" : "its reservation"}`;
      }
    } catch {
      stopReason = "the ledger cannot be trusted";
    }
  }

  async function decide(lines: TakeLines | null) {
    if (lines === null || lines.lines.length === 0) return;
    const body = requestFor(lines.lines, candidates); // lines and candidates only
    if (body === null || findDecided(store, body)) return; // too long is a miss, see score.ts
    await send({ call: "decide", body_bytes: Buffer.byteLength(body, "utf8") }, input.decideTimeoutMs, async (options) => {
      const { answer, latencyMs } = await callPrism(body, options);
      store.decided.push({ body_sha256: sha256(body), probabilities: answer.probabilities, latency_ms: Math.round(latencyMs) });
      input.save();
      return { latencyMs, inputTokens: answer.inputTokens };
    });
  }

  // Whatever goes wrong in here, the stage is closed and its receipt gets written.
  try {
    if (stage === "hear") {
      for (const { slot, mode } of hearJobs()) {
        const clip = clips.get(slot.name)!;
        const clip_sha256 = sha256(clip.audio);
        if (findHeard(store, clip_sha256, mode)) continue;
        await send({ call: "hear", seconds: clip.seconds }, input.hearTimeoutMs, async (options) => {
          const { transcript, latencyMs } = await callSaaras(buildHearForm(clip.audio, mode, slot.language), options);
          store.heard.push({ clip_sha256, mode, transcript, latency_ms: Math.round(latencyMs) });
          input.save();
          return { latencyMs, inputTokens: null };
        });
      }
      for (const take of takes()) await decide(rawLines(take, clips, store, deck));
    } else {
      for (const take of takes()) await decide(fixedLines(take, input.fixed!, deck));
    }
  } catch {
    stopReason ??= "internal error";
  }

  let status: RunStatus = calls.every((c) => c.error === null) && stopReason === null ? "complete" : "incomplete";
  try {
    appendSpeechEvent(ledgerPath, { type: "stage_end", stage, status }, now());
  } catch {
    status = "incomplete";
    stopReason ??= "the ledger cannot be trusted";
  }
  return { calls, status, stopReason };
}
