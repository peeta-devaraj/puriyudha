// Everything about talking to Prism: build the request, check the reply, send it.
// Nothing here can be told which card is secret. There is no parameter for it.
import {
  CHOICE_TOLERANCE,
  ENDPOINT,
  INSTRUCTIONS,
  MAX_BODY_BYTES,
  MAX_LINE_CHARACTERS,
  MAX_LINES,
  MODEL,
  NOT_ENOUGH_DESCRIPTION,
  NOT_ENOUGH_ID,
  RESERVE_EXTRA_TOKENS,
  RETRY_AFTER_MAX_SECONDS,
  RETRY_DELAY_MAX_MS,
  RETRY_DELAY_MIN_MS,
  SEAT_BUDGET_CODE,
  SUM_TOLERANCE,
} from "../config.ts";
import type { Candidate, Card, Probabilities } from "../core/types.ts";

const FLOAT_NOISE = 1e-9;

// ---- Building the request ----

const byId = (a: Candidate, b: Candidate) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function toCandidates(deck: readonly Card[]): Candidate[] {
  const candidates = deck.map(({ id, listener_description }) => ({ id, listener_description }));
  candidates.push({ id: NOT_ENOUGH_ID, listener_description: NOT_ENOUGH_DESCRIPTION });
  if (new Set(candidates.map((c) => c.id)).size !== candidates.length) throw new Error("Two options share an id");
  return candidates.sort(byId);
}

export class RequestRefused extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`The request was not built: ${reason}`);
    this.name = "RequestRefused";
    this.reason = reason;
  }
}

export function buildBeliefRequest(admittedLines: readonly string[], candidates: readonly Candidate[]): string {
  if (admittedLines.length === 0) throw new RequestRefused("there are no lines");
  if (admittedLines.length > MAX_LINES) throw new RequestRefused(`more than ${MAX_LINES} lines`);
  for (const line of admittedLines) {
    if (typeof line !== "string") throw new RequestRefused("a line is not text");
    if ([...line].length > MAX_LINE_CHARACTERS) {
      throw new RequestRefused(`a line is over ${MAX_LINE_CHARACTERS} characters`);
    }
  }
  const criteria = Object.fromEntries([...candidates].sort(byId).map((c) => [c.id, c.listener_description]));
  const body = JSON.stringify({
    model: MODEL,
    state: { heard_so_far: [...admittedLines] },
    questions: { concept: { type: "choice", instructions: INSTRUCTIONS, criteria } },
  });
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) throw new RequestRefused(`over ${MAX_BODY_BYTES} bytes`);
  return body;
}

// ---- Checking the reply ----

export type BeliefAnswer = {
  probabilities: Probabilities;
  choice: string;
  inputTokens: number;
  // Rescaled by Sarvam, so 0.80 shows as about 0.783 with 13 options. Recorded, never used.
  confidence: number | null;
};

// A rejected reply. The reason is one of our own fixed phrases, never text from the reply.
export class InvalidResponse extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`The reply was rejected: ${reason}`);
    this.name = "InvalidResponse";
    this.reason = reason;
  }
}

function asObject(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new InvalidResponse(`${what} is missing`);
  return value as Record<string, unknown>;
}

export function parseBeliefResponse(json: unknown, expectedIds: readonly string[]): BeliefAnswer {
  const reply = asObject(json, "the reply object");
  const concept = asObject(asObject(reply.answers, "answers").concept, "answers.concept");
  if (concept.type !== "choice") throw new InvalidResponse("the answer type is not choice");

  const received = asObject(concept.probabilities, "probabilities");
  if (expectedIds.some((id) => !Object.hasOwn(received, id))) throw new InvalidResponse("an option is missing");
  if (Object.keys(received).length !== expectedIds.length) throw new InvalidResponse("there is an extra option");

  const probabilities: Record<string, number> = {};
  let sum = 0;
  for (const id of expectedIds) {
    const value = received[id];
    if (typeof value !== "number" || !Number.isFinite(value)) throw new InvalidResponse("a probability is not a number");
    if (value < 0 || value > 1) throw new InvalidResponse("a probability is outside 0 to 1");
    probabilities[id] = value;
    sum += value;
  }
  if (Math.abs(sum - 1) > SUM_TOLERANCE + FLOAT_NOISE) throw new InvalidResponse("the probabilities do not add up to 1");

  const { choice } = concept;
  if (typeof choice !== "string" || !expectedIds.includes(choice)) throw new InvalidResponse("the choice is not an option");
  if (Math.max(...Object.values(probabilities)) - probabilities[choice] > CHOICE_TOLERANCE + FLOAT_NOISE) {
    throw new InvalidResponse("the choice is not the highest option");
  }

  const inputTokens = asObject(reply.usage, "usage").input_tokens;
  if (typeof inputTokens !== "number" || !Number.isSafeInteger(inputTokens) || inputTokens < 0) {
    throw new InvalidResponse("input_tokens is not a whole number");
  }
  const confidence = typeof concept.confidence === "number" ? concept.confidence : null;
  return { probabilities, choice, inputTokens, confidence };
}

// ---- Sending ----

export type PrismErrorKind = "http" | "timeout" | "network" | "invalid_response";

// Carries the status and request id. Never the key, a line of text or the reply.
export class PrismError extends Error {
  readonly kind: PrismErrorKind;
  readonly status: number | null;
  readonly requestId: string | null;
  readonly reason: string | null;
  readonly seatBudgetExhausted: boolean;
  readonly inputTokens: number | null; // usage that came back with the failed reply, if any
  constructor(
    kind: PrismErrorKind,
    details: {
      status?: number;
      requestId?: string | null;
      reason?: string;
      seatBudgetExhausted?: boolean;
      inputTokens?: number | null;
    } = {},
  ) {
    const status = details.status ?? null;
    const requestId = details.requestId ?? null;
    const reason = details.reason ?? null;
    super(`Prism ${kind}: status ${status ?? "none"}, request ${requestId ?? "unknown"}${reason ? `, ${reason}` : ""}`);
    this.name = "PrismError";
    this.kind = kind;
    this.status = status;
    this.requestId = requestId;
    this.reason = reason;
    this.seatBudgetExhausted = details.seatBudgetExhausted ?? false;
    this.inputTokens = details.inputTokens ?? null;
  }
}

export type CallOptions = {
  fetchImpl: typeof fetch;
  key: string;
  timeoutMs: number;
  // Runs before every attempt, retries included. Throwing here refuses the attempt.
  beforeAttempt: (attempt: number) => void | Promise<void>;
  // Replaced in tests so that nothing really waits.
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  clock?: () => number;
};

export type CallResult = {
  answer: BeliefAnswer;
  attempts: number;
  latencyMs: number; // from the first send to a valid answer, retries included
  requestId: string | null;
};

type Reply = { status: number; text: string; retryAfter: string | null; requestIdHeader: string | null };

export const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function sendOnce(body: string, options: CallOptions): Promise<Reply> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new PrismError("timeout"));
    }, options.timeoutMs);
  });
  const exchange = (async () => {
    const response = await options.fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { "api-subscription-key": options.key, "content-type": "application/json" },
      body,
      redirect: "error", // a redirect would carry the key to another address
      signal: controller.signal,
    });
    return {
      status: response.status,
      text: await response.text(),
      retryAfter: response.headers.get("retry-after"),
      requestIdHeader: response.headers.get("x-request-id"),
    };
  })();
  exchange.catch(() => {}); // it may still fail after the deadline has already won
  try {
    return await Promise.race([exchange, deadline]);
  } catch {
    // The original error is dropped on purpose: it could quote a header.
    throw new PrismError(controller.signal.aborted ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
  }
}

// The id comes from outside, so it is kept only if it looks like an id and
// repeats neither the key nor anything we sent.
function safeRequestId(reply: Reply, json: unknown, body: string, key: string): string | null {
  const parsed = json as { request_id?: unknown; error?: { request_id?: unknown } } | null | undefined;
  const id = reply.requestIdHeader ?? parsed?.error?.request_id ?? parsed?.request_id;
  if (typeof id !== "string" || !/^[\w.:-]{1,100}$/.test(id)) return null;
  return id.includes(key) || key.includes(id) || body.includes(id) ? null : id;
}

// A reply we cannot use may still say what it cost.
function reportedTokens(json: unknown): number | null {
  const tokens = (json as { usage?: { input_tokens?: unknown } } | null | undefined)?.usage?.input_tokens;
  return typeof tokens === "number" && Number.isInteger(tokens) && tokens >= 0 ? tokens : null;
}

function retryDelay(retryAfter: string | null, random: () => number): number {
  if (retryAfter !== null && /^\d+$/.test(retryAfter.trim())) {
    const seconds = Number(retryAfter);
    if (seconds <= RETRY_AFTER_MAX_SECONDS) return seconds * 1_000;
  }
  return RETRY_DELAY_MIN_MS + random() * (RETRY_DELAY_MAX_MS - RETRY_DELAY_MIN_MS);
}

export async function callPrism(body: string, options: CallOptions): Promise<CallResult> {
  const { sleep = realSleep, random = Math.random, clock = () => performance.now() } = options;
  // The options we asked about are the options we must get back.
  const expectedIds = Object.keys(JSON.parse(body).questions.concept.criteria);
  const tokensReserved = Buffer.byteLength(body, "utf8") + RESERVE_EXTRA_TOKENS;
  let firstSentAt: number | null = null;

  for (let attempt = 1; ; attempt++) {
    await options.beforeAttempt(attempt);
    firstSentAt ??= clock();
    const reply = await sendOnce(body, options);

    let json: unknown;
    try {
      json = JSON.parse(reply.text);
    } catch {
      json = undefined;
    }
    const requestId = safeRequestId(reply, json, body, options.key);
    const { status } = reply;
    const inputTokens = reportedTokens(json);

    if (status === 200) {
      try {
        const answer = parseBeliefResponse(json, expectedIds);
        return { answer, attempts: attempt, latencyMs: clock() - firstSentAt, requestId };
      } catch (error) {
        const reason = error instanceof InvalidResponse ? error.reason : "it could not be read";
        throw new PrismError("invalid_response", { status, requestId, reason, inputTokens });
      }
    }

    const seatBudgetExhausted = reply.text.includes(SEAT_BUDGET_CODE);
    const overReserved = inputTokens !== null && inputTokens > tokensReserved; // then the run has to stop
    const mayRetry = attempt === 1 && !seatBudgetExhausted && !overReserved && (status === 503 || status === 429);
    if (!mayRetry) throw new PrismError("http", { status, requestId, seatBudgetExhausted, inputTokens });
    await sleep(retryDelay(reply.retryAfter, random));
  }
}
