// Sends one run, in order, and stops early when it should.
import { MAX_ERRORS_IN_A_ROW, MIN_GAP_MS, STOP_STATUSES } from "../config.ts";
import type { Probabilities, RunNumber, RunStatus } from "../core/types.ts";
import { callPrism, PrismError } from "../sarvam/prism.ts";
import type { PrismErrorKind } from "../sarvam/prism.ts";
import { appendEvent, costMicroInr, LedgerDamaged, LimitReached, reservationMicroInr, reserve, settle, summarise } from "./ledger.ts";
import type { Limits, RunIdentity } from "./ledger.ts";
import type { PlannedRequest } from "./plan.ts";

export type RequestError = {
  kind: PrismErrorKind | "refused" | "internal";
  reason: string | null;
  status: number | null;
  request_id: string | null;
};

// `answer` and `error` are both null for a request that was never reached.
export type RequestResult = {
  request: PlannedRequest;
  answer: { probabilities: Probabilities; confidence: number | null; inputTokens: number; latencyMs: number } | null;
  error: RequestError | null;
  attempts: number;
  // Set when a reply used more than was reserved for it. Amounts in millionths of a rupee.
  overrun: { inputTokens: number; reserved: number; measured: number } | null;
};

export type RunOutput = {
  results: RequestResult[];
  status: RunStatus;
  stopReason: string | null;
  attempts: number;
  retries: number;
};

export type RunInput = {
  run: RunNumber;
  plan: readonly PlannedRequest[];
  identity: RunIdentity;
  key: string;
  limits: Limits;
  ledgerPath: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  clock: () => number; // steady milliseconds, for gaps and latency
  now: () => number; // time of day
  shouldStop?: () => boolean;
};

function describe(error: unknown): RequestError {
  if (error instanceof PrismError) {
    return { kind: error.kind, reason: error.reason, status: error.status, request_id: error.requestId };
  }
  const refused = error instanceof LimitReached || error instanceof LedgerDamaged;
  const reason = error instanceof LimitReached ? error.limit : error instanceof Error ? error.name : "unknown";
  return { kind: refused ? "refused" : "internal", reason, status: null, request_id: null };
}

// Some failures mean that carrying on would only waste attempts.
function reasonToStop(error: unknown, request: PlannedRequest, errorsInARow: number): string | null {
  if (error instanceof LimitReached) return `limit: ${error.limit}`;
  if (error instanceof LedgerDamaged) return "the ledger cannot be trusted";
  if (!(error instanceof PrismError)) return "internal error";
  if (error.seatBudgetExhausted) return "seat budget exhausted";
  if (error.status !== null && STOP_STATUSES.includes(error.status)) return `status ${error.status}`;
  if (request.kind === "smoke") return "the smoke call failed";
  if (errorsInARow >= MAX_ERRORS_IN_A_ROW) return `${MAX_ERRORS_IN_A_ROW} errors in a row`;
  return null;
}

export async function executeRun(input: RunInput): Promise<RunOutput> {
  const { run, plan, ledgerPath, limits, clock, now } = input;
  const results: RequestResult[] = plan.map((request) => ({ request, answer: null, error: null, attempts: 0, overrun: null }));
  let stopReason: string | null = null;
  let errorsInARow = 0;
  let lastStart: number | null = null;

  appendEvent(ledgerPath, { type: "run_start", run, ...input.identity }, now());

  for (const result of results) {
    if (input.shouldStop?.()) stopReason = "stopped by the owner";
    if (stopReason !== null) break;
    const { request } = result;
    let reservation = 0;
    let usedTokens: number | null = null;
    try {
      const { answer, latencyMs } = await callPrism(request.body, {
        fetchImpl: input.fetchImpl,
        key: input.key,
        timeoutMs: input.timeoutMs,
        sleep: input.sleep,
        random: input.random,
        clock,
        beforeAttempt: async () => {
          const wait = lastStart === null ? 0 : lastStart + MIN_GAP_MS - clock();
          if (wait > 0) await input.sleep(Math.ceil(wait));
          const attempt = {
            run,
            sent: request.kind === "smoke" ? ("smoke" as const) : ("explanation" as const),
            bodyBytes: Buffer.byteLength(request.body, "utf8"),
          };
          reservation = reserve(ledgerPath, attempt, limits, now()); // throws if a limit would be passed
          result.attempts++;
          lastStart = clock();
        },
      });
      result.answer = {
        probabilities: answer.probabilities,
        confidence: answer.confidence,
        inputTokens: answer.inputTokens,
        latencyMs,
      };
      usedTokens = answer.inputTokens;
      errorsInARow = 0;
    } catch (error) {
      result.error = describe(error);
      errorsInARow++;
      stopReason = reasonToStop(error, request, errorsInARow);
      if (error instanceof PrismError) usedTokens = error.inputTokens;
    }
    if (usedTokens === null) continue;
    try {
      const reserved = reservationMicroInr(Buffer.byteLength(request.body, "utf8"));
      const measured = costMicroInr(usedTokens);
      if (measured > reserved) result.overrun = { inputTokens: usedTokens, reserved, measured };
      if (result.answer !== null || result.overrun !== null) settle(ledgerPath, run, reservation, usedTokens, now());
      if (result.overrun !== null) {
        // The estimate was wrong, so it can no longer protect the limit. Stop here.
        const overLimit = summarise(ledgerPath).microInr > limits.budgetMicroInr;
        stopReason = `measured usage passed ${overLimit ? "the approved local limit" : "its reservation"}`;
      }
    } catch {
      stopReason = "the ledger cannot be trusted"; // the answer stands, but nothing more is sent
    }
  }

  // Complete means every planned request was sent. Errors, or a reason to stop that
  // came with the last reply, do not buy a second go with the same settings.
  let status: RunStatus = results.every((r) => r.attempts > 0) ? "complete" : "incomplete";
  try {
    appendEvent(ledgerPath, { type: "run_end", run, status }, now());
  } catch {
    status = "incomplete";
    stopReason ??= "the ledger cannot be trusted";
  }
  const attempts = results.reduce((sum, r) => sum + r.attempts, 0);
  const requestsSent = results.filter((r) => r.attempts > 0).length;
  return { results, status, stopReason, attempts, retries: attempts - requestsSent };
}
