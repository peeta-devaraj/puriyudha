// What every spending record has to offer the game, and when it says no. The record on
// this computer (budget.ts) and the shared one online (../online/counter.ts) follow the
// same rules. No file access here, so it runs on any host.
import { LimitReached } from "../runner/limits.ts";
import type { SpeechCall, SpeechLimits } from "../runner/limits.ts";
import { PLAY_ATTEMPTS_PER_MINUTE } from "../settings.ts";

export type Budget = {
  reserve: (call: SpeechCall) => Promise<number>; // throws when the attempt may not be sent
  // Every reserved attempt needs one of these two. Both throw Unreconciled if they can't be written.
  settle: (reservation: number, inputTokens: number) => Promise<void>; // what it really used
  keep: (reservation: number, because: KeptBecause) => Promise<void>; // use unknown: the full reservation counts
  isOpen: () => Promise<boolean>; // whether one more typed line of any size would fit
  // The same as keep, and closes play for good in the same step: Sarvam refused the key or
  // the account. Only needed where the server doesn't remember it by itself.
  refuse?: (reservation: number) => Promise<void>;
};
// Offline nothing is spent, so nothing is counted.
export const NOTHING_TO_SPEND: Budget = { reserve: async () => 0, settle: async () => {}, keep: async () => {}, isOpen: async () => true };

export class TooBusy extends Error {}
export class BudgetUnavailable extends Error {} // another process holds the file and won't let go
export class Unreconciled extends Error {
  constructor() {
    super("What an earlier attempt cost is not on record, so live play stays closed. If another copy of the game is waiting for an answer, try again in a moment. Otherwise see docs/PLAY.md");
  }
}
export const KEPT = ["answered", "retried", "http", "timeout", "network", "invalid_response", "unknown"] as const;
export type KeptBecause = (typeof KEPT)[number];

// Why one more attempt of this size may not be sent, or null. After an overrun the
// estimates can't be trusted, so play stays closed until the owner has looked.
export function refusal(spent: { attempts: number; microInr: number; overruns: number; lastMinute: number }, amount: number, limits: SpeechLimits): Error | null {
  if (spent.attempts + 1 > limits.attempts) return new LimitReached("attempts_in_total");
  if (spent.overruns > 0 || spent.microInr + amount > limits.budgetMicroInr) return new LimitReached("local_budget");
  return spent.lastMinute + 1 > PLAY_ATTEMPTS_PER_MINUTE ? new TooBusy() : null;
}
