// The game answers with Sarvam only if every condition here holds. If one is missing,
// the program stops. It never falls back to test data on its own, and never guesses.
import type { Card } from "../core/types.ts";
import type { Environment } from "../runner/gate.ts";
import { MICRO_INR, PLAY_MAX_ATTEMPTS, PLAY_MAX_BUDGET_INR } from "../settings.ts";
import { isPastDate } from "../speech/gate.ts";
import type { SpeechLimits } from "../speech/ledger.ts";

export type PlayApproval = { key: string; limits: SpeechLimits; data_settings_checked: string };

export function checkPlay(env: Environment, deck: readonly Card[], now: number): { approval: PlayApproval | null; problems: string[] } {
  const problems: string[] = [];
  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");

  // Its own variable, so that approving a test never pays for the game.
  const text = env.APPROVED_PLAY_BUDGET_INR ?? "";
  const rupees = /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
  if (!(rupees > 0 && rupees <= PLAY_MAX_BUDGET_INR)) problems.push(`APPROVED_PLAY_BUDGET_INR must be above 0 and no more than ${PLAY_MAX_BUDGET_INR}`);

  // How many requests in all, retries included and counted over every start in this folder.
  const count = env.APPROVED_PLAY_ATTEMPTS ?? "";
  const attempts = /^\d{1,4}$/.test(count) ? Number(count) : 0;
  if (!(attempts >= 1 && attempts <= PLAY_MAX_ATTEMPTS)) problems.push(`APPROVED_PLAY_ATTEMPTS must be a whole number from 1 to ${PLAY_MAX_ATTEMPTS}`);

  const checked = env.PLAY_DATA_SETTINGS_CHECKED ?? "";
  if (!isPastDate(checked, now)) problems.push("PLAY_DATA_SETTINGS_CHECKED must be the date you checked the account's data settings, as YYYY-MM-DD");

  const unapproved = deck.filter((card) => card.description_approved !== true).map((card) => card.id);
  if (deck.length === 0 || unapproved.length > 0) problems.push(`Descriptions not approved: ${unapproved.join(", ")}`);

  if (problems.length > 0) return { approval: null, problems };
  return { approval: { key, limits: { attempts, budgetMicroInr: Math.floor(rupees * MICRO_INR) }, data_settings_checked: checked }, problems };
}
