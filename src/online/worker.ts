// What Cloudflare runs, see wrangler.jsonc. All that is done here is to connect its parts
// to site.ts and counter.ts, which are tested without it.
import type { Card } from "../core/types.ts";
import cards from "../decks/cs-ml.json" with { type: "json" };
import { createCounter } from "./counter.ts";
import type { Message, Reply } from "./counter.ts";
import { checkOnline } from "./gate.ts";
import type { OnlineSettings } from "./gate.ts";
import { createSite } from "./site.ts";

const deck = cards as unknown as readonly Card[];

type Storage = {
  kv: { get: (key: string) => unknown; put: (key: string, value: unknown) => void };
  transactionSync: <T>(work: () => T) => T;
};

// There is exactly one of these for the whole site, and it takes one message at a time.
export class SpendingCounter {
  #take: (message: Message) => Reply;

  constructor({ storage }: { storage: Storage }, env: OnlineSettings) {
    const approved = checkOnline(env, deck, Date.now()).approval?.approved ?? null;
    const store = {
      get: (key: string) => storage.kv.get(key),
      put: (key: string, value: unknown) => storage.kv.put(key, value),
      together: <T>(work: () => T) => storage.transactionSync(work),
    };
    this.#take = createCounter(store, approved, () => Date.now());
  }

  async fetch(request: Request): Promise<Response> {
    const message = await request.json();
    return Response.json({ reply: this.#take(message) }); // nothing waits in here
  }
}

export default {
  fetch: createSite({ deck, fetchImpl: (url, how) => fetch(url, how), report: (problem) => console.warn(problem) }),
};
