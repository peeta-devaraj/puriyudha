// The spending record of the online game: one counter for every visitor, wherever they
// are. It follows the rules of the record on this computer (../web/budget.ts). Every
// attempt is reserved before it is sent and gets one outcome.
//
// One attempt at a time for everybody. The next one is let through only when the outcome
// of the last one is on record, so whatever goes wrong, at most one cost is unknown. An
// attempt whose outcome doesn't come closes live play, and so does one that cost more than
// was reserved for it, and a refused key. Only the owner opens it again.
//
// Nothing here waits, so no two messages can mix. An outcome may be told twice, because
// the sender repeats it when no answer came. It counts once. A reservation is never let
// through twice, not even one that was only announced as given up.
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

export type Ending =
  | { do: "settle"; ticket: number; tokens: number }
  | { do: "keep"; ticket: number; because: KeptBecause }
  | { do: "refuse"; ticket: number }; // Sarvam refused the key or the account
export type Message =
  | { do: "reserve"; ticket: number; call: SpeechCall; visitor: string }
  | Ending
  | { do: "lose"; about: Ending } // the sender could not get this one through
  | { do: "forget"; ticket: number } // it was never sent, because no answer to "reserve" came back
  | { do: "look" }; // may one more typed line of any size be sent?
export type Reply = "ok" | "wait" | "used_up" | "busy" | "closed"; // "wait": somebody else's attempt is under way

type State = {
  attempts: number; // of every opening together. This and the next one never go back to zero
  microInr: number; // settled amounts, and full reservations where the use is not known
  day: string; // in India
  today: number; // attempts on that day
  recent: number[]; // when the attempts of the last minute were made
  waiting: Record<string, { at: number; opening: string }>; // no outcome yet
  stopped: { opening: string; because: "refused" | "overrun" | "lost"; at: string } | null;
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
    const isLost = (attempt: State["waiting"][string]) => Math.abs(at - attempt.at) >= LONGEST_ATTEMPT_MS;
    const underWay = Object.values(state.waiting).filter((attempt) => attempt.opening === approved.opening);
    if (underWay.some(isLost)) return "closed";
    if (state.attempts + 1 > approved.attempts || state.today + 1 > approved.perDay) return "used_up";
    if (underWay.length > 0) return "wait"; // before the money, because its outcome may free some
    const refused = refusal({ attempts: state.attempts, microInr: state.microInr, overruns: 0, lastMinute: state.recent.length }, amount, approved);
    return refused === null ? "ok" : refused instanceof LimitReached ? "used_up" : "busy";
  }

  function reserve(ticket: number, call: SpeechCall, visitor: string): Reply {
    if (find(ticket) !== undefined) return "closed"; // whatever became of it, this one is taken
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

  // The outcome, its cost and, if it comes to that, the closing are one step. `stops` says
  // that this outcome closes live play whatever it cost.
  function finish(ticket: number, outcome: string, cost: number | null, stops: "refused" | "lost" | null = null): Reply {
    underWay.get(ticket)?.();
    underWay.delete(ticket);
    const attempt = find(ticket);
    if (attempt === undefined) return "closed"; // this is not the counter it was reserved in
    if (attempt.outcome !== null) return attempt.outcome === outcome ? "ok" : "closed"; // said twice
    const at = now();
    const state = load(at);
    const amount = cost ?? attempt.reserved_micro_inr;
    if (!isCount(amount)) return "closed";
    const { [ticket]: _, ...waiting } = state.waiting;
    const because = amount > attempt.reserved_micro_inr ? "overrun" : stops;
    store.together(() => {
      store.put(nameOf(ticket), { ...attempt, outcome, micro_inr: amount } satisfies Attempt);
      store.put("state", { ...state, microInr: state.microInr - attempt.reserved_micro_inr + amount, waiting, stopped: because === null ? state.stopped : stopped(because, at) } satisfies State);
    });
    return "ok";
  }
  const stopped = (because: "refused" | "overrun" | "lost", at: number) => ({ opening: approved?.opening ?? "", because, at: timeInIst(at) });

  const tell = (ending: Ending): [outcome: string, cost: number | null, stops: "refused" | null] =>
    ending.do === "settle" ? [`used ${ending.tokens} tokens`, costMicroInr(ending.tokens), null] : ending.do === "keep" ? [ending.because, null, null] : ["refused", null, "refused"];

  // The sender tried to tell this outcome and never heard that it arrived. If it had arrived,
  // all is well. If not, it is recorded now with the higher of the two amounts, and live play
  // closes: something between the two is broken, and the owner has to look.
  function lose(about: Ending): Reply {
    const { ticket } = about;
    const [outcome, cost] = tell(about);
    const attempt = find(ticket);
    if (attempt?.outcome === outcome) return "ok";
    const known = cost !== null && isCount(cost) ? cost : 0;
    if (attempt?.outcome !== null) {
      const at = now(); // unknown here, or on record with another outcome
      store.put("state", { ...load(at), stopped: stopped("lost", at) } satisfies State);
    } else finish(ticket, `lost: ${outcome}`, Math.max(attempt.reserved_micro_inr, known), "lost");
    return "closed";
  }

  // Leaves a mark even if the reservation never arrived, in case it is only late.
  function forget(ticket: number): Reply {
    if (find(ticket) !== undefined) return finish(ticket, "not sent", null);
    store.put(nameOf(ticket), { at: timeInIst(now()), opening: approved?.opening ?? "", reserved_micro_inr: 0, outcome: "not sent", micro_inr: 0 } satisfies Attempt);
    return "ok";
  }

  return (message) => {
    switch (message.do) {
      case "reserve":
        return reserve(message.ticket, message.call, message.visitor);
      case "settle":
      case "keep":
      case "refuse":
        return finish(message.ticket, ...tell(message));
      case "lose":
        return lose(message.about);
      case "forget":
        return forget(message.ticket);
      case "look": {
        const at = now();
        const answer = verdict(load(at), reservationMicroInr(MAX_BODY_BYTES), at);
        return answer === "busy" || answer === "wait" ? "ok" : answer; // that passes in a moment
      }
      default:
        return "closed";
    }
  };
}
