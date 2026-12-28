// The two questions the game may ask: what does she believe after these lines, and what
// was said in this clip. Neither can carry the card that was drawn, a prompt, a model or
// an address, so nobody can use it to reach Sarvam freely. The server on this computer
// (handler.ts) and the one online (../online/worker.ts) both answer with this code.
import { looksLikeInstruction } from "../core/instructions.ts";
import { isTooLong, tidyLine } from "../core/lines.ts";
import type { FailureKind } from "../core/round.ts";
import type { Card } from "../core/types.ts";
import { costMicroInr, LedgerDamaged, LimitReached, speechAmount } from "../runner/limits.ts";
import type { SpeechCall } from "../runner/limits.ts";
import { buildBeliefRequest, callPrism, RequestRefused, toCandidates } from "../sarvam/prism.ts";
import { ProviderError } from "../sarvam/transport.ts";
import type { CallOptions } from "../sarvam/transport.ts";
import {
  BELIEVE_TIMEOUT_MS,
  CLIP_MAX_BYTES,
  HEAR_TIMEOUT_MS,
  MAX_LINES,
  PLAYER_QUESTIONS_AT_ONCE,
  PLAYER_QUESTIONS_PER_MINUTE,
  TRANSCRIPT_MAX_CHARACTERS,
} from "../settings.ts";
import { buildHearForm, callSaaras, SaarasError } from "../speech/saaras.ts";
import { cleanClip, ClipRefused } from "../speech/wav.ts";
import { createLimiter } from "./limiter.ts";
import type { Limiter } from "./limiter.ts";
import { BudgetUnavailable, NOTHING_TO_SPEND, TooBusy, Unreconciled } from "./spending.ts";
import type { Budget, KeptBecause } from "./spending.ts";

const MAX_REQUEST_BYTES = 8_000;

export const headersFor = (microphone: boolean) => ({
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": `camera=(), microphone=(${microphone ? "self" : ""}), geolocation=()`,
  "cache-control": "no-store",
});

class Shut extends Error {} // nothing more is sent until the next start

// "Closed" and "used up" mean that trying again will not help.
function failureOf(error: unknown): FailureKind {
  if (error instanceof LimitReached) return "used_up";
  if (error instanceof TooBusy) return "busy";
  if (error instanceof Shut || error instanceof Unreconciled || error instanceof LedgerDamaged || error instanceof BudgetUnavailable) return "closed";
  if (!(error instanceof ProviderError)) return "unreachable";
  if (error.kind === "timeout") return "timeout";
  if (error.kind === "invalid_response") return "bad_reply";
  return isRefusal(error) ? "closed" : "unreachable";
}
const isRefusal = (error: ProviderError) => error.seatBudgetExhausted || [401, 402, 403].includes(error.status ?? 0);
const STATUS: Record<FailureKind, number> = { timeout: 504, unreachable: 502, bad_reply: 502, busy: 429, used_up: 503, closed: 503 };

// Exactly {"lines": [...]}, one to five of them, each already tidy and none an order to her.
function readLines(text: string, deck: readonly Card[]): string[] | null {
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== "object" || Object.keys(value).join() !== "lines" || !Array.isArray(value.lines)) return null;
    const { lines } = value;
    const fits = lines.length >= 1 && lines.length <= MAX_LINES;
    const clean = lines.every((line: unknown) => typeof line === "string" && line !== "" && line === tidyLine(line) && !isTooLong(line) && !looksLikeInstruction(line, deck));
    return fits && clean ? lines : null;
  } catch {
    return null;
  }
}

// Stops reading as soon as it is too much, whatever the request says about its size.
async function readBody(request: Request, maxBytes: number): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > maxBytes) return null; // leaving the loop tells the sender to stop
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export type AnswerOptions = {
  deck: readonly Card[];
  origin: string; // the only address this server answers to
  source: "test_data" | "live";
  transport: Pick<CallOptions, "fetchImpl" | "key"> & Partial<Omit<CallOptions, "beforeAttempt">>;
  microphone?: boolean; // whether speech is offered at all
  budget?: Budget; // required when live
  limiter?: Limiter;
  report?: (problem: string) => void; // for the person running the server. Never holds a line or a key
};
export type Answers = {
  send: (status: number, type: string, body: string) => Response;
  json: (status: number, value: unknown) => Response;
  refuse: (status: number) => Response;
  isOpen: () => Promise<boolean>; // whether a new round could be answered
  answer: (path: string, request: Request, player: string) => Promise<Response> | null; // null if that is no question
};

export function createAnswers(options: AnswerOptions): Answers {
  const { deck, origin, source, transport, microphone = false, report = () => {} } = options;
  if (source !== "test_data" && options.budget === undefined) throw new Error("Live play needs a spending record");
  const budget = options.budget ?? NOTHING_TO_SPEND;
  const limiter = options.limiter ?? createLimiter({ perMinute: PLAYER_QUESTIONS_PER_MINUTE, atOnce: PLAYER_QUESTIONS_AT_ONCE }, Date.now);
  const candidates = toCandidates(deck);
  const headers = headersFor(microphone);
  let isShut = false;

  const send = (status: number, type: string, body: string) => new Response(body, { status, headers: { ...headers, "content-type": `${type}; charset=utf-8` } });
  const json = (status: number, value: unknown) => send(status, "application/json", JSON.stringify(value));
  const refuse = (status: number) => json(status, { error: "bad_request" });

  // Reserves every attempt before it leaves, and writes down how it ended. An answer whose
  // cost can't be written down is not passed on, and shuts live play here and at every start.
  async function paid<T>(cost: SpeechCall, timeoutMs: number, call: (options: CallOptions) => Promise<{ value: T; tokens: number | null }>): Promise<T> {
    let underWay: number | null = null; // the reservation of an attempt without an outcome
    const finish = async (outcome: number | KeptBecause, isRefused = false) => {
      if (underWay === null) return;
      const reservation = underWay;
      underWay = null;
      try {
        if (typeof outcome === "number") await budget.settle(reservation, outcome);
        else if (isRefused && budget.refuse) await budget.refuse(reservation);
        else await budget.keep(reservation, outcome);
      } catch (error) {
        isShut = true;
        report(`What attempt ${reservation} cost could not be written down${typeof outcome === "number" ? ` (${outcome} tokens)` : ""}. Live play is closed and stays closed. See docs/PLAY.md.`);
        throw error;
      }
    };
    try {
      const { value, tokens } = await call({
        timeoutMs,
        ...transport,
        beforeAttempt: async () => {
          await finish("retried");
          if (isShut) throw new Shut();
          underWay = await budget.reserve(cost);
        },
      });
      await finish(tokens ?? "answered");
      return value;
    } catch (error) {
      const isRefused = error instanceof ProviderError && isRefusal(error);
      if (isRefused) {
        isShut = true;
        report(`Sarvam refused the key or the account (status ${error.status}). ${budget.refuse ? "Live play stays closed until the owner gives a new ONLINE_OPENING" : "Nothing more is sent until the server is started again"}.`);
      } else if (error instanceof Unreconciled && !isShut) {
        isShut = true; // another copy of the server lost track of what an attempt cost
        report(error.message);
      } else if (error instanceof LedgerDamaged || error instanceof BudgetUnavailable) {
        report("The spending record in receipts/play can't be used, so nothing is sent.");
      }
      // A failed reply can still report more use than was reserved for it.
      const used = error instanceof ProviderError && cost.call === "decide" ? error.inputTokens : null;
      const ranOver = used !== null && costMicroInr(used) > speechAmount(cost);
      await finish(ranOver ? used : error instanceof ProviderError ? error.kind : "unknown", isRefused);
      throw error;
    }
  }

  async function believe(body: Buffer): Promise<object | null> {
    const lines = readLines(body.toString("utf8"), deck);
    if (lines === null) return null;
    const request = buildBeliefRequest(lines, candidates);
    const probabilities = await paid({ call: "decide", body_bytes: Buffer.byteLength(request, "utf8") }, BELIEVE_TIMEOUT_MS, async (how) => {
      const { answer } = await callPrism(request, how);
      return { value: answer.probabilities, tokens: answer.inputTokens };
    });
    return { probabilities };
  }

  // English only. The clip is rebuilt with nothing in it but sound, and kept nowhere.
  async function hear(body: Buffer): Promise<object | null> {
    const clip = cleanClip(body);
    const transcript = await paid({ call: "hear", seconds: clip.seconds }, HEAR_TIMEOUT_MS, async (how) => {
      const heard = await callSaaras(buildHearForm(clip.audio, "transcribe", "en"), how);
      if ([...heard.transcript].length > TRANSCRIPT_MAX_CHARACTERS) throw new SaarasError("invalid_response", { status: 200, reason: "the transcript is too long" });
      return { value: heard.transcript, tokens: null };
    });
    return { transcript };
  }

  const questions = new Map([["/api/believe", { type: "application/json", maxBytes: MAX_REQUEST_BYTES, answer: believe }]]);
  if (microphone) questions.set("/api/hear", { type: "audio/wav", maxBytes: CLIP_MAX_BYTES, answer: hear });

  async function ask(request: Request, player: string, question: { type: string; maxBytes: number; answer: (body: Buffer) => Promise<object | null> }): Promise<Response> {
    if (request.method !== "POST") return refuse(405);
    if (request.headers.get("origin") !== origin) return refuse(403);
    if ((request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return refuse(403);
    if (request.headers.get("content-type") !== question.type) return refuse(415);
    const body = await readBody(request, question.maxBytes);
    if (body === null) return refuse(413);
    const leave = limiter.enter(player);
    if (leave === null) return json(STATUS.busy, { error: "busy" });
    try {
      const answer = await question.answer(body);
      return answer === null ? refuse(400) : json(200, { source, ...answer });
    } catch (error) {
      if (error instanceof RequestRefused || error instanceof ClipRefused) return refuse(400);
      const failure = failureOf(error);
      return json(STATUS[failure], { error: failure });
    } finally {
      leave();
    }
  }

  return {
    send,
    json,
    refuse,
    isOpen: async () => !isShut && (await budget.isOpen()),
    answer: (path, request, player) => {
      const question = questions.get(path);
      return question === undefined ? null : ask(request, player, question);
    },
  };
}
