// The speech test may send nothing unless every condition here holds.
import { MICRO_INR, SPOKEN_WORDS_NOTES } from "../settings.ts";
import type { Provenance } from "../core/types.ts";
import type { Environment } from "../runner/gate.ts";
import type { SpeechLimits, Stage } from "./ledger.ts";
import { limitsFor, VOICES } from "./voices.ts";
import type { Voices } from "./voices.ts";

export type SpeechApproval = { stage: Stage; key: string; limits: SpeechLimits; words: Provenance; data_settings_checked: string };

export const isPastDate = (text: string, now: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = Date.parse(`${text}T00:00:00+05:30`);
  return Number.isFinite(day) && new Date(day + 5.5 * 3_600_000).toISOString().startsWith(text) && day <= now;
};

export function checkSpeech(stage: string | undefined, env: Environment, now: number, voices: Voices = "human"): { approval: SpeechApproval | null; problems: string[] } {
  const problems: string[] = [];
  if (stage !== "hear" && stage !== "corrected") problems.push("Say which stage this is: --stage hear or --stage corrected");

  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");

  // Each test has its own variable, so approving one never covers another.
  const { budget, max_inr } = VOICES[voices];
  const text = env[budget] ?? "";
  const rupees = /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
  if (!(rupees > 0 && rupees <= max_inr)) {
    problems.push(`${budget} must be above 0 and no more than ${max_inr}`);
  }

  // The lines for the computer voices were written by AI, so there is nothing to declare.
  const words = voices === "computer" ? "ai-assisted-development" : env.SPEECH_WORDS ?? "";
  if (!Object.hasOwn(SPOKEN_WORDS_NOTES, words)) {
    problems.push(`SPEECH_WORDS must say whose words were spoken: ${Object.keys(SPOKEN_WORDS_NOTES).join(" or ")}`);
  }

  const checked = env.SPEECH_DATA_SETTINGS_CHECKED ?? "";
  if (!isPastDate(checked, now)) {
    problems.push("SPEECH_DATA_SETTINGS_CHECKED must be the date you checked the account's data settings, as YYYY-MM-DD");
  }

  if (problems.length > 0) return { approval: null, problems };
  const limits = { ...limitsFor(voices), budgetMicroInr: Math.floor(rupees * MICRO_INR) };
  return { approval: { stage: stage as Stage, key, limits, words: words as Provenance, data_settings_checked: checked }, problems };
}
