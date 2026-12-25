// What may be written down about a speech stage. No transcript, no line, no key, no
// request text: only counts, probabilities, times and amounts.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { settingsFingerprint } from "../config.ts";
import { CLIPS_PER_RECORDING, HEAR_MODEL, MICRO_INR, SPEECH_CONCEPTS, SPOKEN_WORDS_NOTES } from "../settings.ts";
import type { Candidate, Provenance } from "../core/types.ts";
import { timeInIst } from "../runner/chain.ts";
import { SPEECH_LIMIT_NOTE } from "./ledger.ts";
import type { SpeechLimits, SpeechSummary, Stage } from "./ledger.ts";
import { clipSlots } from "./plan.ts";
import type { Clips, StageOutput } from "./run.ts";
import type { SpeechEvaluation } from "./score.ts";
import { sha256 } from "./store.ts";

export const speechFingerprint = (candidates: readonly Candidate[]) =>
  createHash("sha256")
    .update(JSON.stringify({ hear_model: HEAR_MODEL, concepts: SPEECH_CONCEPTS, clips: CLIPS_PER_RECORDING, belief: settingsFingerprint(candidates) }))
    .digest("hex");

export type SpeechReceiptInput = {
  stage: Stage;
  source: "live" | "fake";
  commit: { sha: string; uncommittedChanges: boolean | null };
  startedAt: number;
  identity: { words: Provenance; data_settings_checked: string; fingerprint: string };
  limits: SpeechLimits;
  clips: Clips;
  output: StageOutput;
  evaluation: SpeechEvaluation;
  ledger: SpeechSummary | null;
};

export function buildSpeechReceipt(input: SpeechReceiptInput) {
  const { output, ledger, limits } = input;
  const inr = (micro: number) => micro / MICRO_INR;
  return {
    test: "speech",
    stage: input.stage,
    source: input.source,
    status: output.status,
    stopped_because: output.stopReason,
    started_at: timeInIst(input.startedAt),
    commit: input.commit,
    ...input.identity,
    words_note: SPOKEN_WORDS_NOTES[input.identity.words],
    clips: clipSlots().map(({ name }) => ({ name, seconds: Number(input.clips.get(name)!.seconds.toFixed(2)) })),
    clips_sha256: sha256(clipSlots().map(({ name }) => sha256(input.clips.get(name)!.audio)).join("\n")),
    this_stage: {
      requests: output.calls.length,
      attempts: output.calls.reduce((sum, c) => sum + c.attempts, 0),
      calls: output.calls,
    },
    local_budget: {
      note: SPEECH_LIMIT_NOTE,
      approved_inr: inr(limits.budgetMicroInr),
      attempts_so_far: ledger?.attempts ?? null,
      attempts_allowed: limits.attempts,
      estimated_inr_so_far: ledger ? inr(ledger.microInr) : null,
      replies_over_their_reservation: ledger?.overruns ?? null,
    },
    results: input.evaluation,
  };
}

export function writeSpeechReceipt(folder: string, stage: Stage, startedAt: number, receipt: object): string {
  mkdirSync(folder, { recursive: true });
  const stamp = timeInIst(startedAt).slice(0, 23).replace(/\D/g, "");
  const path = join(folder, `speech-${stage}-${stamp}.json`);
  writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" }); // never overwrites
  return path;
}
