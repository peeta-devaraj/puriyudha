// Every setting, limit and pass mark lives here and nowhere else.
import { createHash } from "node:crypto";
import type { Candidate } from "./core/types.ts";

// What Prism is asked
export const ENDPOINT = "https://api.sarvam.ai/v2/systemone";
export const MODEL = "sarvam-prism";
export const INSTRUCTIONS =
  "A speaker is describing one concept without naming it. Which concept do these lines describe?";
export const NOT_ENOUGH_ID = "not_enough_yet";
export const NOT_ENOUGH_DESCRIPTION = "The lines do not yet separate one concept from the others";

// When she locks
export const THRESHOLD = 0.8;
export const TORN_FLOOR = 0.25;

// Request size
export const MAX_LINES = 5;
export const MAX_LINE_CHARACTERS = 200;
export const MAX_BODY_BYTES = 8_000;

// Response tolerance
export const SUM_TOLERANCE = 0.01;
export const CHOICE_TOLERANCE = 0.0001;

// Transport
export const TIMEOUT_MS = 10_000;
export const MIN_GAP_MS = 600; // between the start of one request and the next
export const RETRY_DELAY_MIN_MS = 500;
export const RETRY_DELAY_MAX_MS = 1_500;
export const RETRY_AFTER_MAX_SECONDS = 5;
export const SEAT_BUDGET_CODE = "seat_budget_exhausted_error";
export const STOP_STATUSES: readonly number[] = [400, 401, 402, 403, 422];
export const MAX_ERRORS_IN_A_ROW = 3;

// Runs, attempts and money. Attempt limits include retries.
export const MAX_RUNS = 2;
export const PLANNED_REQUESTS_PER_RUN = 47;
export const MAX_ATTEMPTS_PER_RUN = 60;
export const MAX_ATTEMPTS_TOTAL = 120; // both runs together
export const MAX_BUDGET_INR = 10; // both runs together
export const PRICE_INR_PER_MILLION_INPUT_TOKENS = 4; // before GST
export const RESERVE_EXTRA_TOKENS = 500;
export const RESERVE_MARGIN = 1.25;
export const MICRO_INR = 1_000_000; // money is counted in whole millionths of a rupee
export const ROUGH_BYTES_PER_TOKEN = 3; // a guess, used only for the dry run's likely cost

// Owner's explanations
export const MIN_ENTRY_LINES = 3;
export const PLACEHOLDER = "OWNER TO WRITE";

// Deck
export const DECK_SIZE = 12;
export const GROUP_SIZE = 3;
export const DESCRIPTION_MIN_CHARACTERS = 60;
export const DESCRIPTION_MAX_CHARACTERS = 140;

// Fixed on 24 December, before any output existed. Do not move them.
export const PASS_MARKS = {
  clear_right_first_min: 9, // mark 1, of 12
  vague_false_locks_max: 0, // mark 2, of 4
  clear_right_locked_min: 7, // mark 3, of 12
  clear_wrong_locked_max: 1, // mark 3, of 12
  prism_lead_over_baseline_min: 3, // mark 4, of 12
  latency_p95_max_ms: 2_500, // mark 5
  pairs_both_locked_min: 5, // mark 6, of 6
} as const;

// A short proof of which settings produced a result. Run 2 must differ from a complete run 1.
export function settingsFingerprint(candidates: readonly Candidate[], threshold = THRESHOLD): string {
  const settings = {
    model: MODEL,
    instructions: INSTRUCTIONS,
    candidates: candidates.map((c) => [c.id, c.listener_description]),
    threshold,
  };
  return createHash("sha256").update(JSON.stringify(settings)).digest("hex");
}
