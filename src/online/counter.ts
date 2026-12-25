// The spending record of the online game: one counter for every visitor, wherever they
// are. It follows the rules of the record on this computer (../web/budget.ts). Every
// attempt is reserved before it is sent and gets one outcome. An attempt without an
// outcome closes live play, and so does one that cost more than was reserved for it.
//
// Nothing here waits, so no two messages can mix. Any message may arrive twice, because
// the host repeats one when it isn't sure that it got through. It counts once.
//
// It keeps amounts and times, never a line, a key or a visitor's address.
import { costMicroInr, LedgerDamaged, LimitReached, reservationMicroInr, speechAmount, timeInIst } from "../runner/limits.ts";
import type { SpeechCall, SpeechLimits } from "../runner/limits.ts";
import {
  LONGEST_ATTEMPT_MS,
  MAX_BODY_BYTES,
  PLAYER_QUESTIONS_AT_ONCE,
  PLAYER_QUESTIONS_PER_MINUTE,
  VISITOR_QUESTIONS_PER_HOUR,
} from "../settings.ts";
import { createLimiter } from "../web/limiter.ts";
import { refusal } from "../web/spending.ts";
import type { KeptBecause } from "../web/spending.ts";

export type Store = {
  get: (key: string) => unknown;
  put: (key: string, value: unknown) => void;
  together: <T>(work: () => T) => T; // everything written in `work` is kept, or nothing is
};
// The owner's word. A new name for the opening is how the owner says "I have looked, go on".
export type Approved = SpeechLimits & { opening: string; perDay: number };

export type Message =
  | { do: "reserve"; ticket: number; call: SpeechCall; visitor: string }
  | { do: "settle"; ticket: number; tokens: number }
  | { do: "keep"; ticket: number; because: KeptBecause }
  | { do: "forget"; ticket: number } // it was never sent, because no answer to "reserve" came back
  | { do: "stop" } // Sarvam refused the key or the account
  | { do: "look" }; // may one more typed line of any size be sent?
export type Reply = "ok" | "used_up" | "busy" | "closed";

type State = {
  attempts: number; // of every opening together. This and the next one never go back to zero
  microInr: number; // settled amounts, and full reservations where the use is not known
  day: string; // in India
  today: number; // attempts on that day
  recent: number[]; // when the attempts of the last minute were made
  waiting: Record<string, { at: number; opening: string }>; // no outcome yet
  stopped: { opening: string; because: "refused" | "overrun"; at: string } | null;
};
type Attempt = { at: string; opening: string; reserved_micro_inr: number; outcome: string | null; micro_inr: number };

const NEW: State = { attempts: 0, microInr: 0, day: "", today: 0, recent: [], waiting: {}, stopped: null };
const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;

export function createCounter(store: Store, approved: Approved | null, now: () => number): (message: Message) => Reply {
  // In memory only: who asked, and how often. It is gone when the host lets this rest.
  const visitors = createLimiter({ perMinute: PLAYER_QUESTIONS_PER_MINUTE, atOnce: PLAYER_QUESTIONS_AT_ONCE, perHour: VISITOR_QUESTIONS_PER_HOUR }, now);
  const underWay = new Map<number, () => void>();

  const nameOf = (ticket: number) => `attempt:${ticket}`;
  const find = (ticket: number) => store.get(nameOf(ticket)) as Attempt | undefined;

  function load(at: number): State {
    const saved = (store.get("state") as State | undefined) ?? NEW;
    if (![saved.attempts, saved.microInr, saved.today].every(isCount) || !Array.isArray(saved.recent) || typeof saved.waiting !== "object") throw new LedgerDamaged("the counter is not whole");
    const day = timeInIst(at).slice(0, 10);
    return {
      ...saved,
      day,
      today: saved.day === day ? saved.today : 0,
      recent: saved.recent.filter((time) => at - time < 60_000), // a clock set back counts as recent
    };
  }

  // Why an attempt of this size may not be sent now, or "ok".
  function verdict(state: State, amount: number, at: number): Reply {
    if (approved === null || state.stopped?.opening === approved.opening) return "closed";
    const isLost = (attempt: State["waiting"][string]) => attempt.opening === approved.opening && Math.abs(at - attempt.at) >= LONGEST_ATTEMPT_MS;
    if (Object.values(state.waiting).some(isLost)) return "closed";
    if (state.today + 1 > approved.perDay) return "used_up";
    const refused = refusal({ attempts: state.attempts, microInr: state.microInr, overruns: 0, lastMinute: state.recent.length }, amount, approved);
    return refused === null ? "ok" : refused instanceof LimitReached ? "used_up" : "busy";
  }

  function reserve(ticket: number, call: SpeechCall, visitor: string): Reply {
    if (find(ticket) !== undefined) return "ok"; // said twice
    const at = now();
    const state = load(at);
    const amount = speechAmount(call);
    if (!isCount(amount) || amount === 0) return "closed";
    const answer = verdict(state, amount, at);
    if (answer !== "ok") return answer;
    const leave = visitors.enter(visitor);
    if (leave === null) return "busy";
    const { opening } = approved!;
    // Attempts from before this opening stay counted in full. The owner has looked at them.
    const waiting = Object.fromEntries(Object.entries(state.waiting).filter(([, attempt]) => attempt.opening === opening));
    try {
      store.together(() => {
        store.put(nameOf(ticket), { at: timeInIst(at), opening, reserved_micro_inr: amount, outcome: null, micro_inr: amount } satisfies Attempt);
        store.put("state", {
          ...state,
          attempts: state.attempts + 1,
          microInr: state.microInr + amount,
          today: state.today + 1,
          recent: [...state.recent, at],
          waiting: { ...waiting, [ticket]: { at, opening } },
        } satisfies State);
      });
    } catch (error) {
      leave();
      throw error;
    }
    underWay.set(ticket, leave);
    return "ok";
  }

  function finish(ticket: number, outcome: string, tokens: number | null): Reply {
    underWay.get(ticket)?.();
    underWay.delete(ticket);
    const attempt = find(ticket);
    if (attempt === undefined) return "closed"; // this is not the counter it was reserved in
    if (attempt.outcome !== null) return attempt.outcome === outcome ? "ok" : "closed"; // said twice
    const at = now();
    const state = load(at);
    const cost = tokens === null ? attempt.reserved_micro_inr : costMicroInr(tokens);
    if (!isCount(cost)) return "closed";
    const { [ticket]: _, ...waiting } = state.waiting;
    const ranOver = cost > attempt.reserved_micro_inr;
    store.together(() => {
      store.put(nameOf(ticket), { ...attempt, outcome, micro_inr: cost } satisfies Attempt);
      store.put("state", {
        ...state,
        microInr: state.microInr - attempt.reserved_micro_inr + cost,
        waiting,
        stopped: ranOver ? { opening: approved?.opening ?? attempt.opening, because: "overrun", at: timeInIst(at) } : state.stopped,
      } satisfies State);
    });
    return "ok";
  }

  // Leaves a mark even if the reservation never arrived, in case it is only late.
  function forget(ticket: number): Reply {
    if (find(ticket) !== undefined) return finish(ticket, "not sent", null);
    store.put(nameOf(ticket), { at: timeInIst(now()), opening: approved?.opening ?? "", reserved_micro_inr: 0, outcome: "not sent", micro_inr: 0 } satisfies Attempt);
    return "ok";
  }

  function stop(): Reply {
    const at = now();
    if (approved !== null) store.put("state", { ...load(at), stopped: { opening: approved.opening, because: "refused", at: timeInIst(at) } } satisfies State);
    return "ok";
  }

  return (message) => {
    switch (message.do) {
      case "reserve":
        return reserve(message.ticket, message.call, message.visitor);
      case "settle":
        return finish(message.ticket, `used ${message.tokens} tokens`, message.tokens);
      case "keep":
        return finish(message.ticket, message.because, null);
      case "forget":
        return forget(message.ticket);
      case "stop":
        return stop();
      case "look": {
        const at = now();
        const answer = verdict(load(at), reservationMicroInr(MAX_BODY_BYTES), at);
        return answer === "busy" ? "ok" : answer;
      }
      default:
        return "closed";
    }
  };
}
