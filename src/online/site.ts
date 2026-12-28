// The server side of the online game. The host serves the page itself, so the recorded
// round works even when this doesn't. Only two addresses end up here: may a new round
// start, and what does she believe after these lines. Typed only: speech has no approval.
import { realSleep } from "../sarvam/transport.ts";
import type { Card } from "../core/types.ts";
import { createAnswers } from "../web/answers.ts";
import { counterBudget } from "./budget.ts";
import type { Message, Reply } from "./counter.ts";
import { checkOnline } from "./gate.ts";
import type { OnlineSettings } from "./gate.ts";

// The parts of Cloudflare that are used, and no more.
type Counters = { idFromName: (name: string) => unknown; get: (id: unknown, how?: { locationHint: string }) => { fetch: (url: string, how: RequestInit) => Promise<Response> } };
export type Env = OnlineSettings & { COUNTER: Counters };
export type Context = { waitUntil: (work: Promise<unknown>) => void };

const COUNTER_TIMEOUT_MS = 4_000;

// Homes get a block of IPv6 addresses, so the first half counts as one visitor.
export function visitorOf(address: string | null): string {
  if (address === null || !address.includes(":")) return address ?? "unknown";
  const [before, after] = address.split("::").map((side) => (side === "" ? [] : side.split(":")));
  const groups = after === undefined ? before : [...before, ...Array(Math.max(0, 8 - before.length - after.length)).fill("0"), ...after];
  return groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":");
}

type Site = { deck: readonly Card[]; fetchImpl: typeof fetch; report?: (problem: string) => void; sleep?: (ms: number) => Promise<void>; now?: () => number };
export function createSite({ deck, fetchImpl, report = () => {}, sleep = realSleep, now = Date.now }: Site) {
  return async (request: Request, env: Env, context: Context): Promise<Response> => {
    const url = new URL(request.url);
    const { approval, problems } = checkOnline(env, deck, now());

    // A fresh connection every time, because one that failed stays broken.
    const ask = async (message: Message): Promise<Reply> => {
      const counter = env.COUNTER.get(env.COUNTER.idFromName("everybody"), { locationHint: "apac" });
      const response = await counter.fetch("https://counter/", { method: "POST", body: JSON.stringify(message), signal: AbortSignal.timeout(COUNTER_TIMEOUT_MS) });
      if (!response.ok) throw new Error("The counter did not answer");
      return (await response.json()).reply;
    };

    const { json, refuse, isOpen, answer } = createAnswers({
      deck,
      origin: url.origin, // the host decides which addresses lead here
      source: "live",
      transport: { fetchImpl, key: approval?.key ?? "", sleep },
      budget: counterBudget(ask, visitorOf(request.headers.get("cf-connecting-ip")), sleep, now),
      limiter: { enter: () => () => {} }, // the counter does this, for every visitor in one place
      report,
    });

    if (url.pathname === "/api/open") {
      if (request.method !== "GET") return refuse(405);
      if (approval === null) report(`Live play is closed. ${problems.join(". ")}`);
      return json(200, { open: approval !== null && (await isOpen()) });
    }
    if (url.pathname !== "/api/believe") return json(404, { error: "not_found" });
    if (approval === null) return json(503, { error: "closed" });
    const answered = answer(url.pathname, request, "one")!;
    // A visitor who leaves while she is thinking must not lose the outcome of that attempt.
    context.waitUntil(answered.then(() => {}, () => {}));
    return answered;
  };
}
