// One JSON file per run: what was sent, what came back and what it cost.
// It holds probabilities and counts. It never holds an explanation or the key.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  LOCAL_LIMIT_NOTE,
  MICRO_INR,
  MODEL,
  PASS_MARKS,
  PRICE_INR_PER_MILLION_INPUT_TOKENS,
  PROVENANCE_NOTES,
  RESERVE_EXTRA_TOKENS,
  THRESHOLD,
} from "../config.ts";
import { topOption } from "../core/belief.ts";
import type { RunNumber } from "../core/types.ts";
import { timeInIst } from "./ledger.ts";
import type { LedgerSummary, Limits, RunIdentity } from "./ledger.ts";
import type { RunOutput } from "./run.ts";
import { outcomeOf } from "./score.ts";
import type { Evaluation } from "./score.ts";

export const RUN_2_WARNING = "Development tuning on the same 22 examples. Not independent evidence.";

export type ReceiptInput = {
  run: RunNumber;
  source: "live" | "fake";
  commit: { sha: string; uncommittedChanges: boolean | null };
  startedAt: number;
  identity: RunIdentity;
  limits: Limits;
  changeNote: string | null;
  output: RunOutput;
  evaluation: Evaluation;
  forbiddenWordsUsed: { entry: string; words: string[] }[];
  ledger: LedgerSummary | null;
};

// The local limit next to what was measured. Amounts include the ledger's 25% margin.
function localBudget({ output, ledger, limits }: ReceiptInput) {
  const inr = (microInr: number) => microInr / MICRO_INR;
  return {
    kind: "estimated local reservation limit",
    note: LOCAL_LIMIT_NOTE,
    approved_limit_inr_both_runs: inr(limits.budgetMicroInr),
    total_inr_both_runs: ledger ? inr(ledger.microInr) : null,
    over_the_limit_by_inr: ledger ? inr(Math.max(0, ledger.microInr - limits.budgetMicroInr)) : null,
    replies_over_their_reservation: output.results.flatMap((r, i) =>
      r.overrun
        ? [
            {
              number: i + 1,
              entry: r.request.label,
              input_tokens_reserved_for: Buffer.byteLength(r.request.body, "utf8") + RESERVE_EXTRA_TOKENS,
              input_tokens_measured: r.overrun.inputTokens,
              reserved_inr: inr(r.overrun.reserved),
              measured_inr: inr(r.overrun.measured),
            },
          ]
        : [],
    ),
  };
}

export function buildReceipt(input: ReceiptInput) {
  const { output, evaluation, ledger, identity } = input;
  const inputTokens = output.results.reduce((sum, r) => sum + (r.answer?.inputTokens ?? r.overrun?.inputTokens ?? 0), 0);
  return {
    check: "belief-spike",
    evidence: "development",
    input: {
      provenance: identity.provenance,
      provenance_note: PROVENANCE_NOTES[identity.provenance],
      sha256: identity.input_sha256,
      same_as_run_1: input.run === 2 && ledger ? ledger.runs[1].identity?.input_sha256 === identity.input_sha256 : null,
    },
    source: input.source,
    commit: input.commit.sha,
    uncommitted_changes: input.commit.uncommittedChanges,
    run_at_ist: timeInIst(input.startedAt),
    run: input.run,
    counts_as_used_run: ledger?.runs[input.run].used ?? null,
    status: output.status,
    stop_reason: output.stopReason,
    change_note: input.changeNote,
    warning: input.run === 2 ? RUN_2_WARNING : null,
    model_id: MODEL,
    threshold: THRESHOLD,
    settings_fingerprint: identity.fingerprint,
    pass_marks: PASS_MARKS,
    requests_planned: output.results.length,
    attempts: output.attempts,
    retries: output.retries,
    input_tokens_measured: inputTokens,
    est_cost_inr_before_gst: (inputTokens * PRICE_INR_PER_MILLION_INPUT_TOKENS) / 1_000_000,
    est_cost_covers: "valid answers, and failed replies that reported more than was reserved. Other failed attempts may also have been billed",
    local_budget: localBudget(input),
    ledger_attempts_both_runs: ledger?.attempts ?? null,
    ...evaluation,
    forbidden_words_used: input.forbiddenWordsUsed,
    requests: output.results.map((r, i) => ({
      number: i + 1,
      entry: r.request.label,
      language: r.request.language,
      stage: r.request.stage,
      outcome: outcomeOf(r),
      top: r.answer ? topOption(r.answer.probabilities).id : null,
      probabilities: r.answer?.probabilities ?? null,
      confidence_recorded_not_used: r.answer?.confidence ?? null,
      input_tokens: r.answer?.inputTokens ?? r.overrun?.inputTokens ?? null,
      latency_ms: r.answer ? Math.round(r.answer.latencyMs) : null,
      attempts: r.attempts,
      error: r.error,
    })),
  };
}

export function writeReceipt(folder: string, run: RunNumber, startedAt: number, receipt: object): string {
  mkdirSync(folder, { recursive: true });
  const stamp = timeInIst(startedAt).slice(0, 23).replace(/\D/g, "");
  const path = join(folder, `run-${run}-${stamp}.json`);
  writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" }); // never overwrites
  return path;
}
