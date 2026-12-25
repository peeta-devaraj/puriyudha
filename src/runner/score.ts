// Counts outcomes and applies the pass marks. It never changes or suggests changing them.
import { NOT_ENOUGH_ID, PASS_MARKS, THRESHOLD } from "../config.ts";
import { baselineIsCorrect, rankBaseline } from "../core/baseline.ts";
import { isLocked, observedLogOddsChange, topOption } from "../core/belief.ts";
import { outcomeWithoutTarget, outcomeWithTarget, TARGET_OUTCOMES, VAGUE_OUTCOMES } from "../core/outcomes.ts";
import type { Candidate, EntryKind, Language, Probabilities, Stage } from "../core/types.ts";
import { TA_EN_CARDS } from "./plan.ts";
import type { RequestResult } from "./run.ts";

export type Verdict = "passed" | "failed" | "not decided";
export type Mark = { mark: number; name: string; needs: string; got: string; verdict: Verdict };

const STAGES: readonly Stage[] = ["line_1", "lines_1_2", "all_lines"];

// The smallest value with at least `percent` of the values at or below it.
export function nearestRank(values: readonly number[], percent: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(1, Math.ceil((percent * sorted.length) / 100)) - 1];
}

const wasSent = (r: RequestResult) => r.answer !== null || r.error !== null;
const beliefs = (r: RequestResult): Probabilities | null => r.answer?.probabilities ?? null;

export function outcomeOf(r: RequestResult): string | null {
  if (r.request.kind === "smoke" || !wasSent(r)) return null;
  return r.request.card_id === null
    ? outcomeWithoutTarget(beliefs(r), THRESHOLD)
    : outcomeWithTarget(beliefs(r), r.request.card_id, THRESHOLD);
}

function countOutcomes(results: readonly RequestResult[], names: readonly string[]): Record<string, number> {
  const counts = Object.fromEntries([...names, "not_sent"].map((name) => [name, 0]));
  for (const r of results) counts[outcomeOf(r) ?? "not_sent"]++;
  return counts;
}

function countsFor(results: readonly RequestResult[], kind: EntryKind, stages: readonly Stage[]) {
  const names = kind === "vague" ? VAGUE_OUTCOMES : TARGET_OUTCOMES;
  return Object.fromEntries(
    stages.map((stage) => {
      const here = results.filter((r) => r.request.kind === kind && r.request.stage === stage);
      const inLanguage = (language: Language) => here.filter((r) => r.request.language === language);
      return [
        stage,
        {
          overall: countOutcomes(here, names),
          en: countOutcomes(inLanguage("en"), names),
          "ta-en": countOutcomes(inLanguage("ta-en"), names),
        },
      ];
    }),
  );
}

// Ranked first among the 12 concepts only, so both methods answer the same question.
function prismIsCorrect(p: Probabilities, target: string): boolean {
  const concepts = Object.fromEntries(Object.entries(p).filter(([id]) => id !== NOT_ENOUGH_ID));
  const top = topOption(concepts);
  return top.id === target && !top.tied;
}

function compareMethods(results: readonly RequestResult[], candidates: readonly Candidate[]) {
  const answered = results.filter((r) => r.answer !== null);
  return {
    examples: results.length,
    answered: answered.length,
    prism_right: answered.filter((r) => prismIsCorrect(r.answer!.probabilities, r.request.card_id!)).length,
    baseline_right: answered.filter((r) => baselineIsCorrect(rankBaseline(r.request.lines, candidates), r.request.card_id!))
      .length,
  };
}

export function evaluate(results: readonly RequestResult[], candidates: readonly Candidate[]) {
  const at = (kind: EntryKind, stage: Stage) =>
    results.filter((r) => r.request.kind === kind && r.request.stage === stage);
  const clear = at("clear", "all_lines");
  const vague = at("vague", "all_lines");
  const pair = at("pair", "all_lines");
  const count = (list: readonly RequestResult[], outcome: string) => list.filter((r) => outcomeOf(r) === outcome).length;

  // A mark that needs a result we do not have is "not decided", whatever the rest say.
  const mark = (
    number: number,
    name: string,
    needs: string,
    got: string,
    needed: readonly RequestResult[],
    passed: boolean,
  ): Mark => {
    const missing = needed.filter((r) => r.answer === null).length;
    const verdict: Verdict = missing > 0 || needed.length === 0 ? "not decided" : passed ? "passed" : "failed";
    return { mark: number, name, needs, got: missing > 0 ? `${got}, ${missing} without an answer` : got, verdict };
  };

  const rightLocked = count(clear, "right_locked");
  const rightFirst = rightLocked + count(clear, "right_unlocked");
  const wrongLocked = count(clear, "wrong_locked");
  const falseLocks = count(vague, "false_lock");
  const methods = compareMethods(clear, candidates);
  const lead = methods.prism_right - methods.baseline_right;
  const latencies = results.flatMap((r) => (r.answer ? [r.answer.latencyMs] : []));
  const p95 = nearestRank(latencies, 95);

  const pairs = TA_EN_CARDS.map((card_id) => {
    const taEn = clear.find((r) => r.request.card_id === card_id);
    const en = pair.find((r) => r.request.card_id === card_id);
    return {
      card_id,
      ta_en_probability: taEn?.answer?.probabilities[card_id] ?? null,
      en_probability: en?.answer?.probabilities[card_id] ?? null,
      ta_en_outcome: taEn ? outcomeOf(taEn) : null,
      en_outcome: en ? outcomeOf(en) : null,
    };
  });
  const bothLocked = pairs.filter((p) => p.ta_en_outcome === "right_locked" && p.en_outcome === "right_locked").length;
  const pairResults = [...clear.filter((r) => TA_EN_CARDS.includes(r.request.card_id ?? "")), ...pair];

  const idea: Mark[] = [
    mark(1, "Clear: right concept ranked first", `at least ${PASS_MARKS.clear_right_first_min} of 12`,
      `${rightFirst} of 12`, clear, rightFirst >= PASS_MARKS.clear_right_first_min),
    mark(2, "Vague: false locks", `${PASS_MARKS.vague_false_locks_max} of 4`,
      `${falseLocks} of 4`, vague, falseLocks <= PASS_MARKS.vague_false_locks_max),
    mark(3, "Clear: right and locked, wrong and locked",
      `at least ${PASS_MARKS.clear_right_locked_min} and at most ${PASS_MARKS.clear_wrong_locked_max}`,
      `${rightLocked} and ${wrongLocked}`, clear,
      rightLocked >= PASS_MARKS.clear_right_locked_min && wrongLocked <= PASS_MARKS.clear_wrong_locked_max),
    mark(4, "Prism against the baseline, 12 concepts only", `at least ${PASS_MARKS.prism_lead_over_baseline_min} more right`,
      `${methods.prism_right} against ${methods.baseline_right}`, clear, lead >= PASS_MARKS.prism_lead_over_baseline_min),
    mark(5, "Latency p95", `at most ${PASS_MARKS.latency_p95_max_ms} ms`,
      p95 === null ? "no answers" : `${Math.round(p95)} ms`, results, p95 !== null && p95 <= PASS_MARKS.latency_p95_max_ms),
  ];
  const piles = mark(6, "Pairs: right and locked in both languages", `at least ${PASS_MARKS.pairs_both_locked_min} of 6`,
    `${bothLocked} of 6`, pairResults, bothLocked >= PASS_MARKS.pairs_both_locked_min);

  const verdicts = idea.map((m) => m.verdict);
  const ideaVerdict: Verdict = verdicts.includes("failed") ? "failed" : verdicts.includes("not decided") ? "not decided" : "passed";

  const errors: Record<string, number> = { invalid_response: 0, http: 0, timeout: 0, network: 0, refused: 0, internal: 0 };
  for (const r of results) if (r.error) errors[r.error.kind]++;
  const abstained = (list: readonly RequestResult[]) =>
    list.filter((r) => r.answer !== null && topOption(r.answer.probabilities).id === NOT_ENOUGH_ID).length;

  return {
    idea: { verdict: ideaVerdict, marks_passed: verdicts.filter((v) => v === "passed").length, marks: idea },
    three_piles: { verdict: piles.verdict, marks: [piles] },
    outcomes: {
      clear: countsFor(results, "clear", STAGES),
      vague: countsFor(results, "vague", ["all_lines"]),
      pair: countsFor(results, "pair", ["all_lines"]),
    },
    first_wrong_lock: firstWrongLocks(results),
    // Two different things, kept apart: a reply we rejected, and a valid reply
    // whose top option was "not_enough_yet".
    errors_by_kind: errors,
    genuine_abstentions: {
      clear: abstained(results.filter((r) => r.request.kind === "clear")),
      vague: abstained(vague),
      pair: abstained(pair),
    },
    pairs,
    latency_ms: { answers: latencies.length, p50: nearestRank(latencies, 50), p95 },
    diagnostics: diagnose(results, candidates),
  };
}

export type Evaluation = ReturnType<typeof evaluate>;

// Where a lock on the wrong concept first shows up as lines are added. Only the
// clear explanations are sent in prefixes, so only they are counted. This is about
// the way there: the outcomes above say where each explanation ended.
function firstWrongLocks(results: readonly RequestResult[]) {
  const clear = results.filter((r) => r.request.kind === "clear");
  const entries = [...new Set(clear.map((r) => r.request.card_id!))].map((card_id) => {
    const prefixes = STAGES.map((stage) => clear.find((r) => r.request.card_id === card_id && r.request.stage === stage)!);
    let first: Stage | "never" | "not_known" = "never";
    let locked_on: string | null = null;
    for (const r of prefixes) {
      if (r.answer === null) {
        first = "not_known"; // an unanswered prefix might have been the first
        break;
      }
      if (outcomeOf(r) === "wrong_locked") {
        first = r.request.stage;
        locked_on = topOption(r.answer.probabilities).id;
        break;
      }
    }
    const last = prefixes[prefixes.length - 1];
    return { card_id, language: last.request.language, first_wrong_lock: first, locked_on, final_outcome: outcomeOf(last) ?? "not_sent" };
  });

  const count = (rows: typeof entries) =>
    Object.fromEntries([...STAGES, "never", "not_known"].map((key) => [key, rows.filter((e) => e.first_wrong_lock === key).length]));
  const early = entries.filter((e) => e.first_wrong_lock === "line_1" || e.first_wrong_lock === "lines_1_2");
  return {
    note: "Clear explanations only. Separate from the final outcomes. No pass mark uses it.",
    counts: {
      overall: count(entries),
      en: count(entries.filter((e) => e.language === "en")),
      "ta-en": count(entries.filter((e) => e.language === "ta-en")),
    },
    final_outcome_after_an_early_wrong_lock: Object.fromEntries(
      [...TARGET_OUTCOMES, "not_sent"].map((name) => [name, early.filter((e) => e.final_outcome === name).length]),
    ),
    entries,
  };
}

// Worth looking at. None of this affects a pass mark.
function diagnose(results: readonly RequestResult[], candidates: readonly Candidate[]) {
  const clear = results.filter((r) => r.request.kind === "clear");
  const cards = [...new Set(clear.map((r) => r.request.card_id!))];
  const stagesOf = (card: string) =>
    STAGES.map((stage) => clear.find((r) => r.request.card_id === card && r.request.stage === stage)?.answer?.probabilities ?? null);
  const change = (before: Probabilities | null, after: Probabilities | null, card: string) =>
    before && after ? observedLogOddsChange(before, after, card) : null;
  const english = results.filter((r) => r.request.language === "en" && r.request.stage === "all_lines");

  return {
    note: "Diagnostics only. They never affect a pass mark.",
    right_locks_after_line_1: clear.filter((r) => r.request.stage === "line_1" && outcomeOf(r) === "right_locked").length,
    first_lock: cards.map((card_id) => {
      const stages = stagesOf(card_id);
      const first = stages.findIndex((p) => p !== null && isLocked(p, THRESHOLD));
      return {
        card_id,
        stage: first < 0 ? null : STAGES[first],
        on_the_right_concept: first < 0 ? null : topOption(stages[first]!).id === card_id,
      };
    }),
    observed_log_odds_change: cards.map((card_id) => {
      const [one, two, all] = stagesOf(card_id);
      return { card_id, line_1_to_lines_1_2: change(one, two, card_id), lines_1_2_to_all_lines: change(two, all, card_id) };
    }),
    english_only_comparison: {
      clear: compareMethods(english.filter((r) => r.request.kind === "clear"), candidates),
      clear_and_pair: compareMethods(english.filter((r) => r.request.kind !== "vague"), candidates),
    },
  };
}
