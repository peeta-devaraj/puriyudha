// What an attempt may cost, and the refusals every spending record shares. Plain
// arithmetic without a file or a clock, so it runs on any host.
import {
  MICRO_INR,
  PRICE_INR_PER_AUDIO_MINUTE,
  PRICE_INR_PER_MILLION_INPUT_TOKENS,
  RESERVE_EXTRA_TOKENS,
  RESERVE_MARGIN,
} from "../settings.ts";

export type LimitName = "attempts_in_run" | "attempts_in_total" | "local_budget";
export class LimitReached extends Error {
  readonly limit: LimitName;
  constructor(limit: LimitName) {
    super(`Limit reached: ${limit}`);
    this.name = "LimitReached";
    this.limit = limit;
  }
}

export class LedgerDamaged extends Error {
  constructor(problem: string) {
    super(`The ledger cannot be trusted: ${problem}`);
    this.name = "LedgerDamaged";
  }
}

// Rupees per million tokens is the same number as millionths of a rupee per token.
export const costMicroInr = (tokens: number) =>
  Math.max(0, Math.ceil(tokens * PRICE_INR_PER_MILLION_INPUT_TOKENS * RESERVE_MARGIN - 1e-9));
export const reservationMicroInr = (bodyBytes: number) => costMicroInr(bodyBytes + RESERVE_EXTRA_TOKENS);
export const audioMicroInr = (seconds: number) =>
  Math.ceil((Math.ceil(seconds) * PRICE_INR_PER_AUDIO_MINUTE * RESERVE_MARGIN * MICRO_INR) / 60 - 1e-6);

export type SpeechCall = { call: "hear"; seconds: number } | { call: "decide"; body_bytes: number };
export const speechAmount = (call: SpeechCall) =>
  call.call === "hear" ? audioMicroInr(call.seconds) : reservationMicroInr(call.body_bytes);
export type SpeechLimits = { attempts: number; budgetMicroInr: number };

export function timeInIst(ms: number): string {
  return new Date(ms + 5.5 * 3_600_000).toISOString().replace("Z", "+05:30");
}

export const isPastDate = (text: string, now: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = Date.parse(`${text}T00:00:00+05:30`);
  return Number.isFinite(day) && new Date(day + 5.5 * 3_600_000).toISOString().startsWith(text) && day <= now;
};
