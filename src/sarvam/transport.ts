// Sending one request to Sarvam, shared by Prism, Saaras and Bulbul: a deadline, one safe
// error type, one retry rule. Errors carry a status and an id. They never carry the
// key, a line of text, a transcript or the reply.
import {
  MAX_REPLY_BYTES,
  RETRY_AFTER_MAX_SECONDS,
  RETRY_DELAY_MAX_MS,
  RETRY_DELAY_MIN_MS,
  SEAT_BUDGET_CODE,
} from "../settings.ts";

export type ProviderErrorKind = "http" | "timeout" | "network" | "invalid_response";
export type ProviderErrorDetails = {
  status?: number;
  requestId?: string | null;
  reason?: string;
  seatBudgetExhausted?: boolean;
  inputTokens?: number | null;
};

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | null;
  readonly requestId: string | null;
  readonly reason: string | null;
  readonly seatBudgetExhausted: boolean;
  readonly inputTokens: number | null; // usage that came back with the failed reply, if any
  constructor(provider: string, kind: ProviderErrorKind, details: ProviderErrorDetails = {}) {
    const status = details.status ?? null;
    const requestId = details.requestId ?? null;
    const reason = details.reason ?? null;
    super(`${provider} ${kind}: status ${status ?? "none"}, request ${requestId ?? "unknown"}${reason ? `, ${reason}` : ""}`);
    this.name = "ProviderError";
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

export type Reply = { status: number; text: string; retryAfter: string | null; requestIdHeader: string | null };
type Outgoing = { url: string; headers: Record<string, string>; body: string | FormData; maxReplyBytes?: number };

export const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// A reply past the limit is dropped, and an empty text then fails every later check.
async function readReply(response: Response, maxBytes: number): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > maxBytes) return "";
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

// `fail` builds the caller's own error type.
export async function sendOnce(
  outgoing: Outgoing,
  options: CallOptions,
  fail: (kind: "timeout" | "network") => Error,
): Promise<Reply> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(fail("timeout"));
    }, options.timeoutMs);
  });
  const exchange = (async () => {
    const response = await options.fetchImpl(outgoing.url, {
      method: "POST",
      headers: { "api-subscription-key": options.key, ...outgoing.headers },
      body: outgoing.body,
      redirect: "error", // a redirect would carry the key to another address
      signal: controller.signal,
    });
    return {
      status: response.status,
      text: await readReply(response, outgoing.maxReplyBytes ?? MAX_REPLY_BYTES),
      retryAfter: response.headers.get("retry-after"),
      requestIdHeader: response.headers.get("x-request-id"),
    };
  })();
  exchange.catch(() => {}); // it may still fail after the deadline has already won
  try {
    return await Promise.race([exchange, deadline]);
  } catch {
    // The original error is dropped on purpose: it could quote a header.
    throw fail(controller.signal.aborted ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// The id comes from outside, so it is kept only if it looks like an id and
// repeats neither the key nor anything we sent.
export function safeRequestId(reply: Reply, json: unknown, sent: string, key: string): string | null {
  const parsed = json as { request_id?: unknown; error?: { request_id?: unknown } } | null | undefined;
  const id = reply.requestIdHeader ?? parsed?.error?.request_id ?? parsed?.request_id;
  if (typeof id !== "string" || !/^[\w.:-]{1,100}$/.test(id)) return null;
  return id.includes(key) || key.includes(id) || sent.includes(id) ? null : id;
}

export const isSeatBudgetExhausted = (reply: Reply) => reply.text.includes(SEAT_BUDGET_CODE);

// One retry, for an overloaded or rate-limited service only.
export const isRetryable = (attempt: number, reply: Reply) =>
  attempt === 1 && !isSeatBudgetExhausted(reply) && (reply.status === 503 || reply.status === 429);

export function retryDelay(retryAfter: string | null, random: () => number): number {
  if (retryAfter !== null && /^\d+$/.test(retryAfter.trim())) {
    const seconds = Number(retryAfter);
    if (seconds <= RETRY_AFTER_MAX_SECONDS) return seconds * 1_000;
  }
  return RETRY_DELAY_MIN_MS + random() * (RETRY_DELAY_MAX_MS - RETRY_DELAY_MIN_MS);
}
