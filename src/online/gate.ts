// Live play is open online only if every condition here holds. The key is a secret kept
// by the host. Everything else is in wrangler.jsonc, so each approval is on record in git.
// Without them the page still works, with the recorded round only.
import type { Card } from "../core/types.ts";
import { isPastDate } from "../runner/limits.ts";
import { MICRO_INR, ONLINE_MAX_ATTEMPTS, ONLINE_MAX_BUDGET_INR } from "../settings.ts";
import type { Approved } from "./counter.ts";

export type OnlineSettings = {
  SARVAM_API_KEY?: string;
  ONLINE_OPENING?: string; // any name. A new one reopens live play after it was stopped
  APPROVED_ONLINE_ATTEMPTS?: string; // in total, retries included, over every opening
  APPROVED_ONLINE_ATTEMPTS_PER_DAY?: string;
  APPROVED_ONLINE_BUDGET_INR?: string; // in total, over every opening
  ONLINE_DATA_SETTINGS_CHECKED?: string;
};

const wholeNumber = (text = "") => (/^\d{1,6}$/.test(text) ? Number(text) : 0);

export function checkOnline(env: OnlineSettings, deck: readonly Card[], now: number): { approval: { key: string; approved: Approved } | null; problems: string[] } {
  const problems: string[] = [];
  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");

  const opening = env.ONLINE_OPENING ?? "";
  if (!/^[\w.-]{1,40}$/.test(opening)) problems.push("ONLINE_OPENING needs a name, such as 2026-12-27");

  const attempts = wholeNumber(env.APPROVED_ONLINE_ATTEMPTS);
  if (!(attempts >= 1 && attempts <= ONLINE_MAX_ATTEMPTS)) problems.push(`APPROVED_ONLINE_ATTEMPTS must be a whole number from 1 to ${ONLINE_MAX_ATTEMPTS}`);
  const perDay = wholeNumber(env.APPROVED_ONLINE_ATTEMPTS_PER_DAY);
  if (!(perDay >= 1 && perDay <= attempts)) problems.push("APPROVED_ONLINE_ATTEMPTS_PER_DAY must be a whole number from 1 to the total");

  const text = env.APPROVED_ONLINE_BUDGET_INR ?? "";
  const rupees = /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
  if (!(rupees > 0 && rupees <= ONLINE_MAX_BUDGET_INR)) problems.push(`APPROVED_ONLINE_BUDGET_INR must be above 0 and no more than ${ONLINE_MAX_BUDGET_INR}`);

  if (!isPastDate(env.ONLINE_DATA_SETTINGS_CHECKED ?? "", now)) problems.push("ONLINE_DATA_SETTINGS_CHECKED must be the date you checked the account's data settings, as YYYY-MM-DD");

  const unapproved = deck.filter((card) => card.description_approved !== true).map((card) => card.id);
  if (deck.length === 0 || unapproved.length > 0) problems.push(`Descriptions not approved: ${unapproved.join(", ")}`);

  if (problems.length > 0) return { approval: null, problems };
  return { approval: { key, approved: { opening, attempts, perDay, budgetMicroInr: Math.floor(rupees * MICRO_INR) } }, problems };
}
