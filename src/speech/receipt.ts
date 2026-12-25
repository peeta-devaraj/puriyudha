// What may be written down about a speech stage. No transcript, no line, no key, no
// request text: only counts, probabilities, times and amounts.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { settingsFingerprint } from "../config.ts";
import { CORRECTION_MAX_CHARACTERS, HEAR_ENDPOINT, MAX_BODY_BYTES, MAX_LINE_CHARACTERS, MAX_LINES, MICRO_INR, SPEECH_RIGHT_MIN, SPOKEN_WORDS_NOTES } from "../settings.ts";
import type { Card } from "../core/types.ts";
import { timeInIst } from "../runner/chain.ts";
import { toCandidates } from "../sarvam/prism.ts";
import { SPEECH_LIMIT_NOTE } from "./ledger.ts";
import type { SpeechLimits, SpeechSummary, Stage, StageIdentity } from "./ledger.ts";
import { clipSlots, hearJobs } from "./plan.ts";
import type { Clips, StageOutput } from "./run.ts";
import type { SpeechEvaluation } from "./score.ts";
import { buildHearForm } from "./saaras.ts";
import { sha256 } from "./store.ts";
import { VOICES } from "./voices.ts";
import type { Voices } from "./voices.ts";

// Everything besides the sound that decides what is sent and how it is judged. The key
// points are left out: they play no part here, so approving them does not stop a test.
export function speechFingerprint(deck: readonly Card[], voices: Voices = "human"): string {
  const hearing = hearJobs().map(({ slot, mode }) => {
    const fields = [...buildHearForm(Buffer.alloc(0), mode, slot.language)].filter(([name]) => name !== "file");
    return [slot.name, fields];
  });
  const settings = {
    voices,
    hearing: [HEAR_ENDPOINT, hearing],
    line_limits: [MAX_LINES, MAX_LINE_CHARACTERS, MAX_BODY_BYTES, CORRECTION_MAX_CHARACTERS],
    names_and_forbidden_words: deck.map((card) => [card.id, card.name_en, card.name_ta, card.variants, card.forbidden]),
    pass_mark: SPEECH_RIGHT_MIN,
    belief: settingsFingerprint(toCandidates(deck)),
  };
  return sha256(JSON.stringify(settings));
}

// The cleaned sound itself, so a new title inside a file is not a new recording.
export const clipHashes = (clips: Clips) => clipSlots().map(({ name }) => sha256(clips.get(name)!.audio));

export type SpeechReceiptInput = {
  stage: Stage;
  source: "live" | "fake";
  voices: Voices;
  commit: { sha: string; uncommittedChanges: boolean | null };
  startedAt: number;
  identity: StageIdentity;
  limits: SpeechLimits;
  clips: Clips;
  output: StageOutput;
  evaluation: SpeechEvaluation | null; // null when the results could not be worked out
  ledger: SpeechSummary | null;
};

export function buildSpeechReceipt(input: SpeechReceiptInput) {
  const { output, ledger, limits } = input;
  const inr = (micro: number) => micro / MICRO_INR;
  return {
    test: input.voices === "computer" ? "computer-voice check" : "speech",
    voices: input.voices,
    voices_note: VOICES[input.voices].note,
    stage: input.stage,
    source: input.source,
    status: output.status,
    stopped_because: output.stopReason,
    started_at: timeInIst(input.startedAt),
    commit: input.commit,
    ...input.identity,
    words_note: SPOKEN_WORDS_NOTES[input.identity.words],
    clips: clipSlots().map(({ name }) => ({ name, seconds: Number(input.clips.get(name)!.seconds.toFixed(2)) })),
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
