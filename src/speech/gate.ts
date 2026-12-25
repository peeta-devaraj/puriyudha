// The speech test may send nothing unless every condition here holds.
import { MICRO_INR, SPEECH_MAX_BUDGET_INR, SPOKEN_WORDS_NOTES } from "../settings.ts";
import type { Provenance } from "../core/types.ts";
import type { Environment } from "../runner/gate.ts";
import { SPEECH_LIMITS } from "./ledger.ts";
import type { SpeechLimits, Stage } from "./ledger.ts";

export type SpeechApproval = { stage: Stage; key: string; limits: SpeechLimits; words: Provenance; data_settings_checked: string };

const isPastDate = (text: string, now: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = Date.parse(`${text}T00:00:00+05:30`);
  return Number.isFinite(day) && new Date(day + 5.5 * 3_600_000).toISOString().startsWith(text) && day <= now;
};

export function checkSpeech(stage: string | undefined, env: Environment, now: number): { approval: SpeechApproval | null; problems: string[] } {
  const problems: string[] = [];
  if (stage !== "hear" && stage !== "corrected") problems.push("Say which stage this is: --stage hear or --stage corrected");

  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");

  // Its own variable, so the budget for the belief test never covers speech.
  const text = env.APPROVED_SPEECH_BUDGET_INR ?? "";
  const rupees = /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
  if (!(rupees > 0 && rupees <= SPEECH_MAX_BUDGET_INR)) {
    problems.push(`APPROVED_SPEECH_BUDGET_INR must be above 0 and no more than ${SPEECH_MAX_BUDGET_INR}`);
  }

  const words = env.SPEECH_WORDS ?? "";
  if (!Object.hasOwn(SPOKEN_WORDS_NOTES, words)) {
    problems.push(`SPEECH_WORDS must say whose words were spoken: ${Object.keys(SPOKEN_WORDS_NOTES).join(" or ")}`);
  }

  const checked = env.SPEECH_DATA_SETTINGS_CHECKED ?? "";
  if (!isPastDate(checked, now)) {
    problems.push("SPEECH_DATA_SETTINGS_CHECKED must be the date you checked the account's data settings, as YYYY-MM-DD");
  }

  if (problems.length > 0) return { approval: null, problems };
  const limits = { ...SPEECH_LIMITS, budgetMicroInr: Math.floor(rupees * MICRO_INR) };
  return { approval: { stage: stage as Stage, key, limits, words: words as Provenance, data_settings_checked: checked }, problems };
}
