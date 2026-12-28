// The counter as one visitor's question sees it. If the counter can't be reached, nothing
// is sent. The amounts are estimates, and Sarvam does not enforce them.
import { LimitReached } from "../runner/limits.ts";
import { LAST_START_MS, TURN_CHECKS, TURN_PAUSE_MS } from "../settings.ts";
import { BudgetUnavailable, TooBusy, Unreconciled } from "../web/spending.ts";
import type { Budget } from "../web/spending.ts";
import type { Ending, Message, Reply } from "./counter.ts";

const TRIES = 3;
const PAUSE_MS = 200;

export function counterBudget(ask: (message: Message) => Promise<Reply>, visitor: string, sleep: (ms: number) => Promise<void>, now: () => number): Budget {
  const askedAt = now(); // there is one of these for each question
  const isLate = () => now() - askedAt > LAST_START_MS;
  async function insist(message: Message): Promise<Reply> {
    for (let tries = 1; ; tries++) {
      try {
        return await ask(message);
      } catch (error) {
        if (tries === TRIES) throw error;
        await sleep(PAUSE_MS * tries);
      }
    }
  }
  // If the outcome can't be told, the counter hears at least that, and closes live play.
  // If that doesn't arrive either, the attempt stays open there, and nobody gets a turn.
  async function finish(ending: Ending): Promise<void> {
    if ((await insist(ending).catch(() => "closed")) === "ok") return;
    if ((await insist({ do: "lose", about: ending }).catch(() => "closed")) === "ok") return; // it had arrived after all
    throw new Unreconciled();
  }
  return {
    reserve: async (call) => {
      if (isLate()) throw new TooBusy();
      // The counter gives out each number once. If one gets lost on the way, nobody uses it.
      const ticket = await insist({ do: "number" }).catch(() => null);
      if (typeof ticket !== "number") throw new BudgetUnavailable();
      let reply: Reply;
      try {
        reply = await ask({ do: "reserve", ticket, call, visitor });
        for (let checks = 1; reply === "wait" && checks < TURN_CHECKS && !isLate(); checks++) {
          await sleep(TURN_PAUSE_MS);
          reply = await ask({ do: "reserve", ticket, call, visitor });
        }
      } catch {
        // It may have been counted all the same. Nothing is sent either way, and the counter hears that.
        await insist({ do: "forget", ticket }).catch(() => {});
        throw new BudgetUnavailable();
      }
      if (reply === "used_up") throw new LimitReached("local_budget");
      if (reply === "busy" || reply === "wait") throw new TooBusy();
      if (reply !== "ok") throw new Unreconciled(); // also if this ticket was used before
      return ticket;
    },
    settle: (ticket, tokens) => finish({ do: "settle", ticket, tokens }),
    keep: (ticket, because) => finish({ do: "keep", ticket, because }),
    isOpen: async () => (await ask({ do: "look" }).catch(() => "closed")) === "ok",
    refuse: (ticket) => finish({ do: "refuse", ticket }),
  };
}
