// Live mode is off unless every condition here holds. Each check fails closed.
import { MAX_BUDGET_INR, MICRO_INR, PROVENANCE_NOTES } from "../config.ts";
import type { Card, Provenance, RunNumber } from "../core/types.ts";
import type { Input } from "./input.ts";
import { DEFAULT_LIMITS } from "./ledger.ts";
import type { Limits } from "./ledger.ts";
import { entryProblems } from "./plan.ts";

export type Environment = Readonly<Record<string, string | undefined>>;

export type LiveRequest = {
  run: string | undefined;
  changeNote: string | undefined;
  env: Environment;
  deck: readonly Card[];
  input: Input | null; // null when the explanations file is missing or unreadable
};

export type LiveApproval = {
  run: RunNumber;
  key: string;
  limits: Limits;
  changeNote: string | null;
  provenance: Provenance;
};

export const PROVENANCE_PROBLEM = `The explanations file must declare its provenance as exactly ${Object.keys(PROVENANCE_NOTES).join(" or ")}`;

// The total for both runs. Plain decimals only: no "1e1", no "Infinity".
export function approvedBudget(text: string | undefined): number | null {
  if (text === undefined || !/^\d+(\.\d+)?$/.test(text)) return null;
  const rupees = Number(text);
  return rupees > 0 && rupees <= MAX_BUDGET_INR ? rupees : null;
}

export function checkLive(request: LiveRequest): { approval: LiveApproval | null; problems: string[] } {
  const { env, deck, input } = request;
  const problems: string[] = [];

  const run = request.run === "1" ? 1 : request.run === "2" ? 2 : null;
  if (run === null) problems.push("Say which run this is: --run 1 or --run 2");

  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");

  const budget = approvedBudget(env.APPROVED_BUDGET_INR);
  if (budget === null) problems.push(`APPROVED_BUDGET_INR must be above 0 and no more than ${MAX_BUDGET_INR}`);

  const unapproved = deck.filter((card) => card.description_approved !== true).map((card) => card.id);
  if (deck.length === 0 || unapproved.length > 0) problems.push(`Descriptions not approved: ${unapproved.join(", ")}`);

  if (input === null) problems.push("fixtures/owner-explanations.json is missing or not in the template's shape");
  else problems.push(...entryProblems(input.entries, deck));
  const provenance = input?.provenance ?? null;
  if (input !== null && provenance === null) problems.push(PROVENANCE_PROBLEM);

  const changeNote = request.changeNote?.trim() || null;
  if (run === 2 && changeNote === null) problems.push('Run 2 needs --change-note "what changed"');
  if (changeNote !== null) {
    // The note goes into the receipt, which must never hold the key or an explanation.
    const secrets = [key, ...(input?.entries ?? []).flatMap((entry) => entry.lines)].map((s) => s.trim()).filter(Boolean);
    if (secrets.some((secret) => changeNote.includes(secret))) {
      problems.push("The change note repeats the key or a line from an explanation");
    }
  }

  if (problems.length > 0 || run === null || budget === null || provenance === null) return { approval: null, problems };
  const limits = { ...DEFAULT_LIMITS, budgetMicroInr: Math.floor(budget * MICRO_INR) };
  return { approval: { run, key, limits, changeNote, provenance }, problems };
}
