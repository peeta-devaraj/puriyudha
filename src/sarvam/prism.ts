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
  SUM_TOLERANCE,
} from "../settings.ts";
import type { Candidate, Card, Probabilities } from "../core/types.ts";
import { isRetryable, isSeatBudgetExhausted, parseJson, ProviderError, realSleep, retryDelay, safeRequestId, sendOnce } from "./transport.ts";
import type { CallOptions, ProviderErrorDetails, ProviderErrorKind } from "./transport.ts";

export { realSleep } from "./transport.ts";
export type { CallOptions } from "./transport.ts";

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

export type PrismErrorKind = ProviderErrorKind;
export class PrismError extends ProviderError {
  constructor(kind: PrismErrorKind, details: ProviderErrorDetails = {}) {
    super("Prism", kind, details);
    this.name = "PrismError";
  }
}

export type CallResult = {
  answer: BeliefAnswer;
  attempts: number;
  latencyMs: number; // from the first send to a valid answer, retries included
  requestId: string | null;
};

// A reply we cannot use may still say what it cost.
function reportedTokens(json: unknown): number | null {
  const tokens = (json as { usage?: { input_tokens?: unknown } } | null | undefined)?.usage?.input_tokens;
  return typeof tokens === "number" && Number.isInteger(tokens) && tokens >= 0 ? tokens : null;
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
    const outgoing = { url: ENDPOINT, headers: { "content-type": "application/json" }, body };
    const reply = await sendOnce(outgoing, options, (kind) => new PrismError(kind));
    const json = parseJson(reply.text);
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

    const overReserved = inputTokens !== null && inputTokens > tokensReserved; // then the run has to stop
    if (!isRetryable(attempt, reply) || overReserved) {
      throw new PrismError("http", { status, requestId, seatBudgetExhausted: isSeatBudgetExhausted(reply), inputTokens });
    }
    await sleep(retryDelay(reply.retryAfter, random));
  }
}
