// Every setting, limit and pass mark lives here and nowhere else. Plain values only,
// so the browser can load this file too.
import type { Provenance } from "./core/types.ts";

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
export const MAX_BUDGET_INR = 10; // both runs together, see LOCAL_LIMIT_NOTE
export const PRICE_INR_PER_MILLION_INPUT_TOKENS = 4; // before GST
export const RESERVE_EXTRA_TOKENS = 500;
export const RESERVE_MARGIN = 1.25;
export const MICRO_INR = 1_000_000; // money is counted in whole millionths of a rupee
export const ROUGH_BYTES_PER_TOKEN = 3; // a guess, used only for the dry run's likely cost

// Printed and recorded wherever the rupee limit appears, so nobody takes it for a guarantee.
export const LOCAL_LIMIT_NOTE =
  "An estimated limit kept on this computer, from request sizes and list prices before GST. " +
  "It is not a Sarvam billing cap, and the real bill can pass it.";

// The explanations file must declare exactly one of these. The program records the
// declaration. It has no way to check it.
export const PROVENANCE_NOTES: Readonly<Record<Provenance, string>> = {
  "human-authored": "Declared human-authored. The program cannot check this. Development input, not independent evidence.",
  "ai-assisted-development":
    "AI-assisted development input, not owner-authored. It can show that the pipeline works. " +
    "It is not evidence about human explanations or about learning in either language.",
};

// The explanations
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

// How long the typed round waits for a decision
export const BELIEVE_TIMEOUT_MS = 5_000;

// Speech test: what Saaras is sent. No keyterms, prompt or hint: there is no setting for one.
export const HEAR_ENDPOINT = "https://api.sarvam.ai/speech-to-text";
export const HEAR_MODEL = "saaras:v4";
export const HEAR_TIMEOUT_MS = 8_000;
export const CORRECTION_MAX_CHARACTERS = 1_000; // for one line changed by hand. What Saaras returns is always kept whole
export const CLIP_SAMPLE_RATE = 16_000;
export const CLIP_MIN_SECONDS = 1;
export const CLIP_MAX_SECONDS = 12;
export const CLIP_MAX_BYTES = 400_000;
export const CLIP_QUIET_PEAK = 650; // of 32,767. Below this a clip is as good as silent

// Speech test: size, limits and pass marks. Fixed on 25 December, before any recording was sent.
export const SPEECH_CONCEPTS: readonly string[] = ["overfitting", "precision", "recursion", "queue"]; // one per group
export const CLIPS_PER_RECORDING = 2;
export const SPEECH_MAX_ATTEMPTS = 60; // every stage together, retries included
export const SPEECH_MAX_BUDGET_INR = 5; // every stage together, see LOCAL_LIMIT_NOTE
export const VOICE_CHECK_MAX_BUDGET_INR = 3; // the computer-voice check, on a ledger of its own
export const PRICE_INR_PER_AUDIO_MINUTE = 0.49; // before GST, billed per second
export const SPEECH_RIGHT_MIN = 3; // of 4, in English and in the better Tamil-English mode
export const SPEECH_SLOW_MS = 5_000; // hearing plus deciding above this changes the design, not the verdict

// Whose words the recordings are. Declared, not checked.
export const SPOKEN_WORDS_NOTES: Readonly<Record<Provenance, string>> = {
  "human-authored": "Declared as the speaker's own words. One speaker, four concepts. Development input, not independent evidence.",
  "ai-assisted-development":
    "Read or adapted from AI-written text. It can show that speech reaches the listener. " +
    "It is not evidence about how people explain things.",
};

// Live play. One spending record is shared by typed lines and speech, and by every
// player, restart and copy of the server that uses this folder. Attempts include retries.
// These two are the most that can be approved. The owner approves the real limits at the start.
export const PLAY_MAX_ATTEMPTS = 300; // in total
export const PLAY_MAX_BUDGET_INR = 10; // in total, see LOCAL_LIMIT_NOTE
export const PLAY_ATTEMPTS_PER_MINUTE = 30; // everybody together
export const PLAYER_QUESTIONS_PER_MINUTE = 20; // one address
export const PLAYER_QUESTIONS_AT_ONCE = 2;

// Online play. One counter for every visitor, kept by the host and never set back. The
// money limit is the same as for live play on this computer. The owner approves the real
// limits, and may only go below these.
export const ONLINE_MAX_ATTEMPTS = 3_000; // in total
export const ONLINE_MAX_BUDGET_INR = 10; // in total, see LOCAL_LIMIT_NOTE
export const VISITOR_QUESTIONS_PER_HOUR = 120; // one address, which a whole office may share
export const LONGEST_ATTEMPT_MS = 30_000; // far beyond any timeout: an attempt this old has lost its outcome
export const TURN_CHECKS = 10; // one request at a time for everybody. So often a visitor asks whether it is their turn,
export const TURN_PAUSE_MS = 500; // with this pause in between
// Cloudflare stops a question 30 seconds after its visitor has left, and then nobody writes
// down what it cost. So a question older than this starts no further request.
export const LAST_START_MS = 12_000;
export const OPEN_CHECK_MS = 4_000; // how long the page listens for whether live play is open. After that it counts as closed
export const OPEN_PATIENCE_MS = 400; // how long the first screen waits for that. Then it is shown, and live play is added later

// Her voice. Every line she has is spoken once by Bulbul, and the recordings come with the
// game, so playing one sends nothing. This counts every attempt ever made, retries included.
export const SPEAK_ENDPOINT = "https://api.sarvam.ai/text-to-speech";
export const SPEAK_MODEL = "bulbul:v4-flash";
export const SPEAK_VOICES: readonly string[] = ["nupur_en_kids", "ishita_en_stories", "aparna_en_companion"]; // to choose from
export const SPEAK_SAMPLE_RATE = 24_000;
export const SPEAK_TIMEOUT_MS = 20_000;
export const SPEAK_MAX_REPLY_BYTES = 800_000; // sound, so far larger than an answer in words
export const PRICE_INR_PER_1000_CHARACTERS = 2; // before GST
export const HER_VOICE_MAX_ATTEMPTS = 200; // in total
export const HER_VOICE_MAX_BUDGET_INR = 10; // in total, see LOCAL_LIMIT_NOTE. The owner approves the real limit

// The game in ten Indian languages. Its own texts are translated once by Sarvam, and the
// translations come with the game, so choosing a language sends nothing to Sarvam. This
// counts every attempt ever made, retries included.
export const TRANSLATE_ENDPOINT = "https://api.sarvam.ai/translate";
export const TRANSLATE_MODELS: readonly string[] = ["mayura:v1", "sarvam-translate:v1"]; // for the recorded explanation. The first can sound like speech, the second is formal
export const CHAT_ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
export const CHAT_MODEL = "sarvam-105b"; // for buttons, labels and notices
export const CHAT_PRICE_INR_PER_MILLION_TOKENS = { in: 10, out: 25 } as const; // before GST
export const TEXTS_PER_QUESTION = 10; // with 20 it lost its place, or its alphabet
export const CHAT_MAX_TOKENS_OUT = 4_096; // the most Sarvam allows on its first plan
export const TRANSLATE_GAP_MS = 1_100; // Sarvam takes 60 texts a minute
export const TRANSLATE_TIMEOUT_MS = 90_000;
export const LANGUAGES_MAX_ATTEMPTS = 1_000; // in total
export const LANGUAGES_MAX_BUDGET_INR = 60; // in total, see LOCAL_LIMIT_NOTE. The owner approves the real limit

// Replies that are longer than any real one are not read to the end
export const MAX_REPLY_BYTES = 64_000;
export const TRANSCRIPT_MAX_CHARACTERS = 1_000; // for one spoken line in the game
