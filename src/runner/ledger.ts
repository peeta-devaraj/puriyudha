// The spending record. Every attempt is reserved here before it is sent, so a crash
// never loses one. The amounts are estimates kept on this computer. Sarvam does not
// see or enforce them. The file is append only and holds no text or key.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import {
  MAX_ATTEMPTS_PER_RUN,
  MAX_ATTEMPTS_TOTAL,
  MAX_BUDGET_INR,
  MAX_RUNS,
  MICRO_INR,
  PRICE_INR_PER_MILLION_INPUT_TOKENS,
  RESERVE_EXTRA_TOKENS,
  RESERVE_MARGIN,
} from "../config.ts";
import type { Provenance, RunNumber, RunStatus } from "../core/types.ts";
import { isProvenance } from "./input.ts";

// What a run was made of: its settings, its examples and who wrote them.
export type RunIdentity = { fingerprint: string; input_sha256: string; provenance: Provenance };

export type LedgerEvent =
  | ({ type: "run_start"; run: RunNumber } & RunIdentity)
  | { type: "reserve"; run: RunNumber; sent: "smoke" | "explanation"; body_bytes: number; micro_inr: number }
  | { type: "settle"; run: RunNumber; reservation: number; input_tokens: number; micro_inr: number }
  | { type: "run_end"; run: RunNumber; status: RunStatus };
type LedgerRecord = LedgerEvent & { seq: number; at: string; prev: string };

export type Limits = { attemptsPerRun: number; attemptsTotal: number; budgetMicroInr: number };
export const DEFAULT_LIMITS: Limits = {
  attemptsPerRun: MAX_ATTEMPTS_PER_RUN,
  attemptsTotal: MAX_ATTEMPTS_TOTAL,
  budgetMicroInr: MAX_BUDGET_INR * MICRO_INR,
};

export type RunSummary = { attempts: number; used: boolean; status: RunStatus; identity: RunIdentity | null };
export type LedgerSummary = {
  attempts: number;
  microInr: number;
  overruns: number; // replies that used more than was reserved for them
  runs: Record<RunNumber, RunSummary>;
};

export class LedgerDamaged extends Error {
  constructor(problem: string) {
    super(`The ledger cannot be trusted: ${problem}`);
    this.name = "LedgerDamaged";
  }
}

export type LimitName = "attempts_in_run" | "attempts_in_total" | "local_budget";
export class LimitReached extends Error {
  readonly limit: LimitName;
  constructor(limit: LimitName) {
    super(`Limit reached: ${limit}`);
    this.name = "LimitReached";
    this.limit = limit;
  }
}

// Rupees per million tokens is the same number as millionths of a rupee per token.
export const costMicroInr = (tokens: number) =>
  Math.max(0, Math.ceil(tokens * PRICE_INR_PER_MILLION_INPUT_TOKENS * RESERVE_MARGIN - 1e-9));
export const reservationMicroInr = (bodyBytes: number) => costMicroInr(bodyBytes + RESERVE_EXTRA_TOKENS);

export function timeInIst(ms: number): string {
  return new Date(ms + 5.5 * 3_600_000).toISOString().replace("Z", "+05:30");
}

const FIRST_PREV = "0".repeat(64);
const hash = (line: string) => createHash("sha256").update(line).digest("hex");
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
// A measured amount may be absurdly large. It is still recorded as it came.
const isAmount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isSha256 = (value: unknown) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

function checkRecord(record: LedgerRecord, earlier: readonly LedgerRecord[], settled: Set<number>): void {
  const where = `line ${earlier.length + 1}`;
  if (record.run !== 1 && record.run !== 2) throw new LedgerDamaged(`${where} has no valid run`);
  if (record.type !== "run_start" && !earlier.some((r) => r.type === "run_start" && r.run === record.run)) {
    throw new LedgerDamaged(`${where} belongs to a run that never started`);
  }
  switch (record.type) {
    case "run_start":
      if (!isSha256(record.fingerprint) || !isSha256(record.input_sha256) || !isProvenance(record.provenance)) {
        throw new LedgerDamaged(`${where} does not say what the run was made of`);
      }
      return;
    case "reserve":
      if (!["smoke", "explanation"].includes(record.sent) || !isCount(record.body_bytes) || !isCount(record.micro_inr)) {
        throw new LedgerDamaged(`${where} is not a valid reservation`);
      }
      return;
    case "settle": {
      const target = earlier[record.reservation - 1];
      if (target?.type !== "reserve" || target.run !== record.run || settled.has(record.reservation)) {
        throw new LedgerDamaged(`${where} settles nothing`);
      }
      if (!isAmount(record.input_tokens) || !isAmount(record.micro_inr)) throw new LedgerDamaged(`${where} has bad amounts`);
      settled.add(record.reservation);
      return;
    }
    case "run_end":
      if (!["complete", "incomplete"].includes(record.status)) throw new LedgerDamaged(`${where} has a bad status`);
      return;
    default:
      throw new LedgerDamaged(`${where} is of an unknown type`);
  }
}

function read(path: string): { records: LedgerRecord[]; lastHash: string } {
  if (!existsSync(path)) {
    // A lost ledger must not hand back a fresh budget.
    const folder = dirname(path);
    if (existsSync(folder) && readdirSync(folder).some((name) => /^run-.*\.json$/.test(name))) {
      throw new LedgerDamaged("it is missing, but receipts from earlier runs exist");
    }
    return { records: [], lastHash: FIRST_PREV };
  }
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new LedgerDamaged("it cannot be read");
  }
  if (text === "") throw new LedgerDamaged("it is empty");
  if (!text.endsWith("\n")) throw new LedgerDamaged("the last line was cut off");

  const records: LedgerRecord[] = [];
  const settled = new Set<number>();
  let lastHash = FIRST_PREV;
  for (const line of text.slice(0, -1).split("\n")) {
    let record: LedgerRecord;
    try {
      record = JSON.parse(line);
    } catch {
      throw new LedgerDamaged(`line ${records.length + 1} is not JSON`);
    }
    if (record === null || typeof record !== "object") throw new LedgerDamaged(`line ${records.length + 1} is not a record`);
    if (record.seq !== records.length + 1 || record.prev !== lastHash) {
      throw new LedgerDamaged(`line ${records.length + 1} was changed, moved or follows a missing line`);
    }
    checkRecord(record, records, settled);
    records.push(record);
    lastHash = hash(line);
  }
  return { records, lastHash };
}

export function appendEvent(path: string, event: LedgerEvent, now: number): number {
  const { records, lastHash } = read(path); // re-read every time: a damaged file stops the run
  const seq = records.length + 1;
  const line = JSON.stringify({ seq, at: timeInIst(now), ...event, prev: lastHash });
  mkdirSync(dirname(path), { recursive: true });
  const file = openSync(path, "a");
  try {
    writeSync(file, `${line}\n`);
    fsyncSync(file); // on disk before the request leaves
  } finally {
    closeSync(file);
  }
  return seq;
}

export function summarise(path: string): LedgerSummary {
  const { records } = read(path);
  const emptyRun = (): RunSummary => ({ attempts: 0, used: false, status: "incomplete", identity: null });
  const summary: LedgerSummary = { attempts: 0, microInr: 0, overruns: 0, runs: { 1: emptyRun(), 2: emptyRun() } };
  const amounts = new Map<number, number>(); // by reservation: the reserved amount, then the settled one
  for (const record of records) {
    const run = summary.runs[record.run];
    if (record.type === "run_start") {
      const { fingerprint, input_sha256, provenance } = record;
      run.identity = { fingerprint, input_sha256, provenance };
      run.status = "incomplete";
    } else if (record.type === "reserve") {
      run.attempts++;
      summary.attempts++;
      if (record.sent === "explanation") run.used = true;
      amounts.set(record.seq, record.micro_inr);
    } else if (record.type === "settle") {
      if (record.micro_inr > amounts.get(record.reservation)!) summary.overruns++;
      amounts.set(record.reservation, record.micro_inr);
    } else {
      run.status = record.status;
    }
  }
  summary.microInr = [...amounts.values()].reduce((a, b) => a + b, 0);
  return summary;
}

// Reserves one attempt, or refuses it. Returns the reservation number.
export function reserve(
  path: string,
  attempt: { run: RunNumber; sent: "smoke" | "explanation"; bodyBytes: number },
  limits: Limits,
  now: number,
): number {
  const summary = summarise(path);
  const amount = reservationMicroInr(attempt.bodyBytes);
  if (summary.runs[attempt.run].attempts + 1 > limits.attemptsPerRun) throw new LimitReached("attempts_in_run");
  if (summary.attempts + 1 > limits.attemptsTotal) throw new LimitReached("attempts_in_total");
  if (summary.microInr + amount > limits.budgetMicroInr) throw new LimitReached("local_budget");
  return appendEvent(
    path,
    { type: "reserve", run: attempt.run, sent: attempt.sent, body_bytes: attempt.bodyBytes, micro_inr: amount },
    now,
  );
}

// After a valid answer, or a failed reply that reports more than was reserved. Every
// other failure keeps its full reservation. The measured amount is written as it is.
export function settle(path: string, run: RunNumber, reservation: number, inputTokens: number, now: number): void {
  const measured = costMicroInr(inputTokens);
  appendEvent(path, { type: "settle", run, reservation, input_tokens: inputTokens, micro_inr: measured }, now);
}

// Why this run may not start, judged from the ledger alone.
export function runProblems(summary: LedgerSummary, run: RunNumber, identity: RunIdentity): string[] {
  const [first, second] = [summary.runs[1], summary.runs[2]];
  const problems: string[] = [];
  if (run > MAX_RUNS) problems.push(`Only ${MAX_RUNS} runs are allowed`);
  if (summary.runs[run].used) problems.push(`Run ${run} has already been used`);
  if (run === 1 && second.attempts > 0) problems.push("Run 2 has already started");
  if (run === 2 && !first.used) problems.push("Run 2 needs a finished or incomplete run 1");
  if (run === 2 && first.used && first.identity) {
    // Run 2 tunes the settings on the same examples. New examples would be a different test.
    if (first.identity.input_sha256 !== identity.input_sha256) {
      problems.push("Run 2 must use the same explanations as run 1, and these have changed");
    }
    if (first.identity.provenance !== identity.provenance) {
      problems.push(`Run 1 was declared ${first.identity.provenance}, and run 2 cannot relabel it`);
    }
    if (first.status === "complete" && first.identity.fingerprint === identity.fingerprint) {
      problems.push("Run 1 was complete, so run 2 needs changed settings, and these are unchanged");
    }
  }
  return problems;
}

// One run at a time. Returns a function that releases the lock, or null if taken.
export function takeLock(path: string, now: number): (() => void) | null {
  mkdirSync(dirname(path), { recursive: true });
  let file: number;
  try {
    file = openSync(path, "wx");
  } catch {
    return null;
  }
  writeSync(file, `${JSON.stringify({ pid: process.pid, at: timeInIst(now) })}\n`);
  closeSync(file);
  return () => rmSync(path, { force: true });
}
