// One JSON file per run: what was sent, what came back and what it cost.
// It holds probabilities and counts. It never holds an explanation or the key.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MICRO_INR, MODEL, PASS_MARKS, PRICE_INR_PER_MILLION_INPUT_TOKENS, THRESHOLD } from "../config.ts";
import { topOption } from "../core/belief.ts";
import type { RunNumber } from "../core/types.ts";
import { timeInIst } from "./ledger.ts";
import type { LedgerSummary } from "./ledger.ts";
import type { RunOutput } from "./run.ts";
import { outcomeOf } from "./score.ts";
import type { Evaluation } from "./score.ts";

export const RUN_2_WARNING = "Development tuning on the same 22 examples. Not independent evidence.";

export type ReceiptInput = {
  run: RunNumber;
  source: "live" | "fake";
  commit: { sha: string; uncommittedChanges: boolean | null };
  startedAt: number;
  fingerprint: string;
  changeNote: string | null;
  output: RunOutput;
  evaluation: Evaluation;
  forbiddenWordsUsed: { entry: string; words: string[] }[];
  ledger: LedgerSummary | null;
};

export function buildReceipt(input: ReceiptInput) {
  const { output, evaluation, ledger } = input;
  const inputTokens = output.results.reduce((sum, r) => sum + (r.answer?.inputTokens ?? 0), 0);
  return {
    check: "belief-spike",
    evidence: "development",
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
    settings_fingerprint: input.fingerprint,
    pass_marks: PASS_MARKS,
    requests_planned: output.results.length,
    attempts: output.attempts,
    retries: output.retries,
    input_tokens_measured: inputTokens,
    est_cost_inr_before_gst: (inputTokens * PRICE_INR_PER_MILLION_INPUT_TOKENS) / 1_000_000,
    est_cost_covers: "valid answers only. Failed attempts may also have been billed",
    ledger_total_inr_both_runs: ledger ? ledger.microInr / MICRO_INR : null,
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
      input_tokens: r.answer?.inputTokens ?? null,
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
