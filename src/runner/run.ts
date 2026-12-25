// Sends one run, in order, and stops early when it should.
import { MAX_ERRORS_IN_A_ROW, MIN_GAP_MS, STOP_STATUSES } from "../config.ts";
import type { Probabilities, RunNumber, RunStatus } from "../core/types.ts";
import { callPrism, PrismError } from "../sarvam/prism.ts";
import type { PrismErrorKind } from "../sarvam/prism.ts";
import { appendEvent, LedgerDamaged, LimitReached, reserve, settle } from "./ledger.ts";
import type { Limits } from "./ledger.ts";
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
  fingerprint: string;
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
  const results: RequestResult[] = plan.map((request) => ({ request, answer: null, error: null, attempts: 0 }));
  let stopReason: string | null = null;
  let errorsInARow = 0;
  let lastStart: number | null = null;

  appendEvent(ledgerPath, { type: "run_start", run, fingerprint: input.fingerprint }, now());

  for (const result of results) {
    if (input.shouldStop?.()) stopReason = "stopped by the owner";
    if (stopReason !== null) break;
    const { request } = result;
    let reservation = 0;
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
            sent: request.kind === "smoke" ? ("smoke" as const) : ("owner" as const),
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
      errorsInARow = 0;
    } catch (error) {
      result.error = describe(error);
      errorsInARow++;
      stopReason = reasonToStop(error, request, errorsInARow);
      continue;
    }
    try {
      settle(ledgerPath, run, reservation, result.answer.inputTokens, now());
    } catch {
      stopReason = "the ledger cannot be trusted"; // the answer stands, but nothing more is sent
    }
  }

  // Complete means the run reached its end. Errors along the way are still errors,
  // but they do not buy a second go with the same settings.
  let status: RunStatus = stopReason === null ? "complete" : "incomplete";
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
