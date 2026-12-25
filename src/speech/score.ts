// Counts what the speech test showed. Hearing and deciding are never added up into
// one score, and hearing time and deciding time are reported apart.
import { SPEECH_CONCEPTS, SPEECH_RIGHT_MIN, SPEECH_SLOW_MS, THRESHOLD } from "../settings.ts";
import { topOption } from "../core/belief.ts";
import { outcomeWithTarget } from "../core/outcomes.ts";
import type { Candidate, Card } from "../core/types.ts";
import { nearestRank } from "../runner/score.ts";
import type { Verdict } from "../runner/score.ts";
import { hearJobs, takes } from "./plan.ts";
import type { Take, TakeLines } from "./plan.ts";
import { fixedLines, heardTexts, rawLines, requestFor } from "./run.ts";
import type { Clips } from "./run.ts";
import type { HearMode } from "./saaras.ts";
import { findDecided, findHeard, sha256 } from "./store.ts";
import type { Store } from "./store.ts";
import type { Voices } from "./voices.ts";

function judge(take: Take, lines: TakeLines | null, store: Store, candidates: readonly Candidate[]) {
  const nothing = { top: null, right_first: null as boolean | null, probabilities: null, decide_ms: null, lines: lines?.lines.length ?? null, dropped_clips: lines?.dropped ?? null, silent_clips: lines?.silent ?? null };
  if (lines === null) return { ...nothing, outcome: "not_heard" };
  // She was given nothing to go on. That is a miss, not an unknown.
  if (lines.lines.length === 0) return { ...nothing, outcome: "nothing_to_send", right_first: false };
  const body = requestFor(lines.lines, candidates);
  // More than she can be sent. She never heard any of it, so it has no score and is a miss.
  if (body === null) return { ...nothing, outcome: "too_long", right_first: false };
  const decided = findDecided(store, body);
  if (!decided) return { ...nothing, outcome: "not_decided" };
  const top = topOption(decided.probabilities);
  return {
    ...nothing,
    outcome: outcomeWithTarget(decided.probabilities, take.concept, THRESHOLD),
    top: top.id,
    right_first: top.id === take.concept && !top.tied,
    probabilities: decided.probabilities,
    decide_ms: decided.latency_ms,
  };
}

const verdict = (right: number, unknown: number): Verdict =>
  right >= SPEECH_RIGHT_MIN ? "passed" : right + unknown >= SPEECH_RIGHT_MIN ? "not decided" : "failed";

const spread = (values: number[]) => ({ count: values.length, p50: nearestRank(values, 50), slowest: values.length ? Math.max(...values) : null });

export function evaluateSpeech(clips: Clips, store: Store, fixed: string[][] | null, deck: readonly Card[], candidates: readonly Candidate[], voices: Voices = "human") {
  const rows = takes().map((take, i) => {
    const raw = judge(take, rawLines(take, clips, store, deck), store, candidates);
    const texts = heardTexts(take, clips, store);
    const corrected = fixed ? judge(take, fixedLines(take, fixed, deck), store, candidates) : null;
    return {
      ...take,
      as_heard: raw,
      clips_corrected: fixed ? texts.filter((text, n) => text !== fixed[i][n]).length : null,
      after_correction: corrected,
      correction_changed_the_top: corrected && corrected.top !== null && raw.top !== null ? corrected.top !== raw.top : null,
    };
  });

  const count = (mode: HearMode, version: "as_heard" | "after_correction") => {
    const judged = rows.filter((r) => r.mode === mode).map((r) => r[version]);
    if (judged.some((j) => j === null)) return null;
    const right = judged.filter((j) => j!.right_first === true).length;
    const unknown = judged.filter((j) => j!.right_first === null).length;
    return { right_first: right, right_and_locked: judged.filter((j) => j!.outcome === "right_locked").length, too_long: judged.filter((j) => j!.outcome === "too_long").length, unknown, of: SPEECH_CONCEPTS.length };
  };
  const counts = (version: "as_heard" | "after_correction") => ({
    english_transcribe: count("transcribe", version),
    tamil_english_codemix: count("codemix", version),
    tamil_english_translate: count("translate", version),
  });
  const asHeard = counts("as_heard");
  const [codemix, translate] = [asHeard.tamil_english_codemix!, asHeard.tamil_english_translate!];
  const tamil = [verdict(codemix.right_first, codemix.unknown), verdict(translate.right_first, translate.unknown)];

  const hearing = (mode: HearMode) =>
    hearJobs().filter((job) => job.mode === mode).flatMap(({ slot }) => {
      const clip = clips.get(slot.name);
      const heard = clip && findHeard(store, sha256(clip.audio), mode);
      return heard ? [heard.latency_ms] : [];
    });
  const hearTimes = { codemix: hearing("codemix"), translate: hearing("translate"), transcribe: hearing("transcribe") };
  const decideTimes = rows.flatMap((r) => (r.as_heard.decide_ms === null ? [] : [r.as_heard.decide_ms]));
  const allHear = Object.values(hearTimes).flat();

  return {
    // The pass mark is about a person speaking. Computer voices get counts and no verdict.
    pass_mark: voices === "computer" ? "none, because nobody spoke" : `right concept ranked first in at least ${SPEECH_RIGHT_MIN} of ${SPEECH_CONCEPTS.length}, judged on the transcripts as heard`,
    verdict: voices === "computer" ? null : {
      english: verdict(asHeard.english_transcribe!.right_first, asHeard.english_transcribe!.unknown),
      tamil_english_better_mode: (tamil.includes("passed") ? "passed" : tamil.includes("not decided") ? "not decided" : "failed") as Verdict,
    },
    as_heard: asHeard,
    after_correction: counts("after_correction"),
    clips_corrected: fixed ? rows.reduce((sum, r) => sum + r.clips_corrected!, 0) : null,
    takes_where_correction_changed_the_top: fixed ? rows.filter((r) => r.correction_changed_the_top).length : null,
    hearing_ms: { codemix: spread(hearTimes.codemix), translate: spread(hearTimes.translate), transcribe: spread(hearTimes.transcribe) },
    deciding_ms: spread(decideTimes),
    slow: allHear.length && decideTimes.length ? Math.max(...allHear) + Math.max(...decideTimes) > SPEECH_SLOW_MS : null,
    takes: rows,
  };
}
export type SpeechEvaluation = ReturnType<typeof evaluateSpeech>;
