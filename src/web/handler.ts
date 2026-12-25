// The whole web side as one function: a Request goes in, a Response comes out. It
// serves a fixed list of files and answers one question. It is never told which card
// was drawn: a request that carries anything besides the lines is refused.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { isTooLong, tidyLine } from "../core/lines.ts";
import type { FailureKind } from "../core/round.ts";
import type { Card } from "../core/types.ts";
import { buildBeliefRequest, callPrism, RequestRefused, toCandidates } from "../sarvam/prism.ts";
import { ProviderError } from "../sarvam/transport.ts";
import type { CallOptions } from "../sarvam/transport.ts";
import { BELIEVE_TIMEOUT_MS, MAX_LINES } from "../settings.ts";
import { loadReplay } from "./replay.ts";

const CLIENT_FILES = [
  "src/client/app.ts",
  "src/client/view.ts",
  "src/core/belief.ts",
  "src/core/debrief.ts",
  "src/core/doll.ts",
  "src/core/guard.ts",
  "src/core/instructions.ts",
  "src/core/lines.ts",
  "src/core/round.ts",
  "src/settings.ts",
];
const MAX_REQUEST_BYTES = 8_000;

const HEADERS = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cache-control": "no-store",
};
const send = (status: number, type: string, body: string) =>
  new Response(body, { status, headers: { ...HEADERS, "content-type": `${type}; charset=utf-8` } });
const json = (status: number, value: unknown) => send(status, "application/json", JSON.stringify(value));

// "Closed" means that trying again will not help: no credit, or a refused key.
function failureOf(error: unknown): FailureKind {
  if (!(error instanceof ProviderError)) return "unreachable";
  if (error.kind === "timeout") return "timeout";
  if (error.kind === "invalid_response") return "bad_reply";
  const closed = error.seatBudgetExhausted || [401, 402, 403].includes(error.status ?? 0);
  return closed ? "closed" : "unreachable";
}
const STATUS: Record<FailureKind, number> = { timeout: 504, unreachable: 502, bad_reply: 502, closed: 503 };

// Exactly {"lines": [...]}, one to five of them, each already tidy.
function readLines(text: string): string[] | null {
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== "object" || Object.keys(value).join() !== "lines" || !Array.isArray(value.lines)) return null;
    const { lines } = value;
    const fits = lines.length >= 1 && lines.length <= MAX_LINES;
    const clean = lines.every((line: unknown) => typeof line === "string" && line !== "" && line === tidyLine(line) && !isTooLong(line));
    return fits && clean ? lines : null;
  } catch {
    return null;
  }
}

export type HandlerOptions = {
  root: string;
  deck: readonly Card[];
  origin: string; // the only address this server answers to
  source: "test_data"; // no live source is wired in this version
  transport: Pick<CallOptions, "fetchImpl" | "key"> & Partial<CallOptions>;
};

export function createHandler(options: HandlerOptions): (request: Request) => Promise<Response> {
  const { root, deck, origin, source, transport } = options;
  const candidates = toCandidates(deck);
  const file = (path: string) => readFileSync(join(root, ...path.split("/")), "utf8");
  const pages = new Map<string, () => Response>([
    ["/", () => send(200, "text/html", file("public/index.html"))],
    ["/icon.svg", () => send(200, "image/svg+xml", file("public/icon.svg"))],
    ["/style.css", () => send(200, "text/css", file("public/style.css"))],
    ["/game.json", () => json(200, { source, deck, replay: loadReplay(root, candidates) })],
    ...CLIENT_FILES.map((path): [string, () => Response] => [`/${path}`, () => send(200, "text/javascript", stripTypeScriptTypes(file(path)))]),
  ]);

  async function believe(request: Request): Promise<Response> {
    if (request.method !== "POST") return json(405, { error: "bad_request" });
    if (request.headers.get("origin") !== origin) return json(403, { error: "bad_request" });
    if (request.headers.get("content-type") !== "application/json") return json(415, { error: "bad_request" });
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_REQUEST_BYTES) return json(413, { error: "bad_request" });
    const lines = readLines(text);
    if (lines === null) return json(400, { error: "bad_request" });
    try {
      const { answer } = await callPrism(buildBeliefRequest(lines, candidates), { timeoutMs: BELIEVE_TIMEOUT_MS, beforeAttempt: () => {}, ...transport });
      return json(200, { source, probabilities: answer.probabilities });
    } catch (error) {
      if (error instanceof RequestRefused) return json(400, { error: "bad_request" });
      const failure = failureOf(error);
      return json(STATUS[failure], { error: failure });
    }
  }

  return async (request) => {
    const url = new URL(request.url);
    if (url.origin !== origin) return json(421, { error: "bad_request" });
    if (url.pathname === "/api/believe") return believe(request);
    const page = pages.get(url.pathname);
    if (page === undefined) return json(404, { error: "not_found" });
    return request.method === "GET" ? page() : json(405, { error: "bad_request" });
  };
}
