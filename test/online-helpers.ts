// A small stand-in for the parts of Cloudflare the online game uses. The code under test
// is the real Worker and the real counter. Like the real host, it hands the counter one
// message at a time, keeps what was written over a restart, and undoes a failed write.
import { SpendingCounter } from "../src/online/worker.ts";
import type { Message, Reply } from "../src/online/counter.ts";
import type { OnlineSettings } from "../src/online/gate.ts";
import { createSite } from "../src/online/site.ts";
import type { Env } from "../src/online/site.ts";
import { deck, KEY, ok, reply } from "./helpers.ts";

export const SITE = "https://puriyudha.example.workers.dev";
export const APPROVED: OnlineSettings = {
  SARVAM_API_KEY: KEY,
  ONLINE_OPENING: "first",
  APPROVED_ONLINE_ATTEMPTS: "3000",
  APPROVED_ONLINE_ATTEMPTS_PER_DAY: "3000",
  APPROVED_ONLINE_BUDGET_INR: "10",
  ONLINE_DATA_SETTINGS_CHECKED: "2026-12-25",
};
export type SavedState = { attempts: number; microInr: number; today: number; waiting: Record<string, unknown>; stopped: { because: string } | null };
type Trouble = "none" | "never arrives" | "answer is lost" | "arrives twice";

export function pretendHost(settings: OnlineSettings = {}, behave: (body: string, n: number) => Response | Promise<Response> = () => ok(reply("stack", 0.9))) {
  const saved = new Map<string, unknown>();
  const world = {
    saved,
    env: { ...APPROVED, ...settings } as OnlineSettings,
    trouble: (_: Message): Trouble => "none",
    messages: [] as Message[],
    sent: [] as string[], // what reached Sarvam
    headers: [] as Record<string, string>[],
    reports: [] as string[],
    afterwards: [] as Promise<unknown>[], // what the host was asked to finish
    brokenDisk: false,
  };
  const storage = {
    kv: {
      get: (key: string) => structuredClone(saved.get(key)),
      put: (key: string, value: unknown) => {
        if (world.brokenDisk) throw new Error("The disk is full");
        saved.set(key, structuredClone(value));
      },
    },
    transactionSync: <T>(work: () => T): T => {
      const before = new Map(saved);
      try {
        return work();
      } catch (error) {
        saved.clear();
        for (const [key, value] of before) saved.set(key, value);
        throw error;
      }
    },
  };
  let counter = new SpendingCounter({ storage }, world.env);
  const deliver = async (body: string) => {
    const response = await counter.fetch(new Request("https://counter/", { method: "POST", body }));
    return response;
  };
  const COUNTER: Env["COUNTER"] = {
    idFromName: (name) => name,
    get: (id) => {
      if (id !== "everybody") throw new Error("There is one counter for everybody");
      return {
        fetch: async (_url, how) => {
          const body = String(how.body);
          const message = JSON.parse(body) as Message;
          world.messages.push(message);
          const trouble = world.trouble(message);
          await new Promise((done) => setImmediate(done)); // messages overtake each other on the way
          if (trouble === "never arrives") throw new Error("Network connection lost");
          if (trouble === "arrives twice") await deliver(body);
          const response = await deliver(body);
          if (trouble === "answer is lost") throw new Error("Network connection lost");
          return response;
        },
      };
    },
  };
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    world.sent.push(String(init.body));
    world.headers.push(init.headers as Record<string, string>);
    return behave(String(init.body), world.sent.length);
  }) as unknown as typeof fetch;
  const site = createSite({ deck, fetchImpl, report: (problem) => void world.reports.push(problem), sleep: async () => {}, now: () => Date.now() });
  const call = (request: Request) => site(request, { ...world.env, COUNTER }, { waitUntil: (work) => void world.afterwards.push(work) });

  return Object.assign(world, {
    call,
    ask: (lines: string[] = ["one"], visitor = "203.0.113.7", headers: Record<string, string> = {}) =>
      call(new Request(`${SITE}/api/believe`, { method: "POST", headers: { origin: SITE, "content-type": "application/json", "cf-connecting-ip": visitor, ...headers }, body: JSON.stringify({ lines }) })),
    isOpen: async () => (await (await call(new Request(`${SITE}/api/open`))).json()).open as boolean,
    state: () => saved.get("state") as SavedState,
    // The host starts everything anew, after a rest or with new settings from the owner.
    restart: (changed: OnlineSettings = {}) => {
      Object.assign(world.env, changed);
      counter = new SpendingCounter({ storage }, world.env);
    },
    tell: async (message: Message): Promise<Reply> => (await (await deliver(JSON.stringify(message))).json()).reply,
  });
}
