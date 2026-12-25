// The six pass marks, each tested on both sides of its line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PASS_MARKS } from "../src/config.ts";
import type { Entry } from "../src/core/types.ts";
import { buildPlan, TA_EN_CARDS } from "../src/runner/plan.ts";
import type { PlannedRequest } from "../src/runner/plan.ts";
import type { RequestResult } from "../src/runner/run.ts";
import { evaluate, nearestRank } from "../src/runner/score.ts";
import { candidates, card, fakeEntries, reply, smokeLines } from "./helpers.ts";

type Belief = [id: string, probability: number] | "error" | "not sent";
type Script = (request: PlannedRequest) => Belief;

const NO = "not_enough_yet";
const perfect: Script = (r) => [r.card_id ?? NO, 0.9];

function results(script: Script, options: { latency?: (i: number) => number; entries?: Entry[] } = {}): RequestResult[] {
  const plan = buildPlan(options.entries ?? fakeEntries(), smokeLines, candidates);
  return plan.map((request, i) => {
    const belief = script(request);
    if (belief === "not sent") return { request, answer: null, error: null, attempts: 0, overrun: null };
    if (belief === "error") {
      return { request, answer: null, error: { kind: "http", reason: null, status: 500, request_id: null }, attempts: 1, overrun: null };
    }
    const { probabilities } = reply(...belief).answers.concept;
    return { request, answer: { probabilities, confidence: null, inputTokens: 600, latencyMs: options.latency?.(i) ?? 100 }, error: null, attempts: 1, overrun: null };
  });
}

const score = (script: Script, options = {}) => evaluate(results(script, options), candidates);
const verdict = (e: ReturnType<typeof evaluate>, n: number) => [...e.idea.marks, ...e.three_piles.marks].find((m) => m.mark === n)!.verdict;

// Changes the first `count` finished clear results, and leaves the others perfect.
function firstClear(count: number, belief: (id: string) => Belief): Script {
  let left = count;
  return (r) => (r.kind === "clear" && r.stage === "all_lines" && left-- > 0 ? belief(r.card_id!) : perfect(r));
}
const wrong = (id: string) => (id === "loop" ? "stack" : "loop");

test("the pass marks are the ones fixed on 24 December", () => {
  assert.deepEqual(PASS_MARKS, {
    clear_right_first_min: 9,
    vague_false_locks_max: 0,
    clear_right_locked_min: 7,
    clear_wrong_locked_max: 1,
    prism_lead_over_baseline_min: 3,
    latency_p95_max_ms: 2_500,
    pairs_both_locked_min: 5,
  });
});

test("a perfect run passes everything", () => {
  const e = score(perfect);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => verdict(e, n)), Array(6).fill("passed"));
  assert.deepEqual([e.idea.verdict, e.idea.marks_passed, e.three_piles.verdict], ["passed", 5, "passed"]);
});

test("mark 1: 9 of 12 passes, 8 fails, and abstaining is a miss", () => {
  assert.equal(verdict(score(firstClear(3, (id) => [wrong(id), 0.5])), 1), "passed");
  assert.equal(verdict(score(firstClear(4, (id) => [wrong(id), 0.5])), 1), "failed");
  assert.equal(verdict(score(firstClear(3, () => [NO, 0.9])), 1), "passed");
  assert.equal(verdict(score(firstClear(4, () => [NO, 0.9])), 1), "failed");
});

test("mark 2: a single false lock on a vague explanation fails", () => {
  let left = 1;
  const e = score((r) => (r.kind === "vague" && left-- > 0 ? ["stack", 0.8] : perfect(r)));
  assert.equal(verdict(e, 2), "failed");
  assert.equal(e.outcomes.vague.all_lines.overall.false_lock, 1);
  assert.equal(verdict(score((r) => (r.kind === "vague" ? ["stack", 0.79] : perfect(r))), 2), "passed");
});

test("mark 3: at least 7 right locks and at most 1 wrong lock", () => {
  assert.equal(verdict(score(firstClear(5, (id) => [id, 0.5])), 3), "passed");
  assert.equal(verdict(score(firstClear(6, (id) => [id, 0.5])), 3), "failed");
  assert.equal(verdict(score(firstClear(1, (id) => [wrong(id), 0.9])), 3), "passed");
  assert.equal(verdict(score(firstClear(2, (id) => [wrong(id), 0.9])), 3), "failed");
});

// Makes the baseline right on `count` clear entries by using the description's own words.
function baselineRight(count: number): Entry[] {
  let left = count;
  return fakeEntries().map((e) =>
    e.kind === "clear" && left-- > 0 ? { ...e, lines: [card(e.card_id!).listener_description, ...e.lines.slice(1)] } : e,
  );
}

test("mark 4: Prism must be right on at least 3 more than the baseline", () => {
  assert.equal(verdict(score(perfect, { entries: baselineRight(9) }), 4), "passed");
  assert.equal(verdict(score(perfect, { entries: baselineRight(10) }), 4), "failed");
  assert.equal(score(perfect, { entries: baselineRight(9) }).idea.marks[3].got, "12 against 9");
});

test("mark 4 ranks the 12 concepts only, so an abstention can still count there", () => {
  const e = evaluate(
    results(perfect).map((r) => {
      if (r.request.kind !== "clear" || r.request.stage !== "all_lines") return r;
      const id = r.request.card_id!;
      const probabilities = Object.fromEntries(candidates.map((c) => [c.id, c.id === NO ? 0.6 : c.id === id ? 0.29 : 0.01]));
      return { ...r, answer: { ...r.answer!, probabilities } };
    }),
    candidates,
  );
  assert.equal(verdict(e, 1), "failed");
  assert.equal(e.outcomes.clear.all_lines.overall.abstained, 12);
  assert.equal(e.idea.marks[3].got, "12 against 0");
});

test("mark 5: p95 at 2.5 s passes, just over fails, and two slow answers in 47 are allowed", () => {
  assert.equal(verdict(score(perfect, { latency: () => 2_500 }), 5), "passed");
  assert.equal(verdict(score(perfect, { latency: () => 2_501 }), 5), "failed");
  assert.equal(verdict(score(perfect, { latency: (i: number) => (i < 2 ? 9_000 : 100) }), 5), "passed");
  assert.equal(verdict(score(perfect, { latency: (i: number) => (i < 3 ? 9_000 : 100) }), 5), "failed");
});

// ---- Mark 6: both languages must be right and locked ----

const pairScore = (cards: readonly string[], kind: "clear" | "pair", belief: (id: string) => Belief) =>
  score((r) => (r.kind === kind && r.stage === "all_lines" && cards.includes(r.card_id!) ? belief(r.card_id!) : perfect(r)));

test("mark 6: 5 of 6 pairs passes and 4 fails, whichever language is the weak one", () => {
  for (const kind of ["clear", "pair"] as const) {
    assert.equal(verdict(pairScore(TA_EN_CARDS.slice(0, 1), kind, (id) => [id, 0.79]), 6), "passed", kind);
    assert.equal(verdict(pairScore(TA_EN_CARDS.slice(0, 2), kind, (id) => [id, 0.79]), 6), "failed", kind);
  }
});

test("mark 6: a lock on the wrong concept does not count as a lock", () => {
  for (const kind of ["clear", "pair"] as const) {
    const e = pairScore(TA_EN_CARDS.slice(0, 2), kind, (id) => [wrong(id), 0.95]);
    assert.equal(verdict(e, 6), "failed", kind);
  }
});

test("mark 6: two halves from different pairs do not add up to a pair", () => {
  const e = score((r) => {
    const weakTamil = r.kind === "clear" && r.stage === "all_lines" && r.card_id === "overfitting";
    const weakEnglish = r.kind === "pair" && r.card_id === "queue";
    return weakTamil || weakEnglish ? [r.card_id!, 0.5] : perfect(r);
  });
  assert.equal(e.three_piles.marks[0].got, "4 of 6");
  assert.equal(verdict(e, 6), "failed");
});

test("the pairs table shows the target's raw probability in each language", () => {
  const e = pairScore(["overfitting"], "pair", (id) => [id, 0.42]);
  assert.deepEqual(e.pairs.map((p) => p.card_id), [...TA_EN_CARDS]);
  assert.deepEqual([e.pairs[0].ta_en_probability, e.pairs[0].en_probability], [0.9, 0.42]);
});

test("mark 6 does not affect the idea, and marks 1 to 5 do not affect the piles", () => {
  const badPairs = pairScore(TA_EN_CARDS, "pair", (id) => [id, 0.3]);
  assert.deepEqual([badPairs.idea.verdict, badPairs.three_piles.verdict], ["passed", "failed"]);
  const slow = score(perfect, { latency: () => 5_000 });
  assert.deepEqual([slow.idea.verdict, slow.idea.marks_passed, slow.three_piles.verdict], ["failed", 4, "passed"]);
});

test("requests that were never sent leave marks undecided and are counted apart", () => {
  const e = score((r) => (r.kind === "pair" ? "not sent" : perfect(r)));
  assert.deepEqual([verdict(e, 1), verdict(e, 5), verdict(e, 6)], ["passed", "not decided", "not decided"]);
  assert.equal(e.outcomes.pair.all_lines.overall.not_sent, 6);
  assert.equal(e.outcomes.pair.all_lines.overall.error, 0);
});

test("a certain failure elsewhere still shows as failed when another mark is undecided", () => {
  const e = score((r) => (r.kind === "vague" ? ["stack", 0.9] : r.kind === "pair" ? "error" : perfect(r)));
  assert.deepEqual([verdict(e, 2), verdict(e, 5), e.idea.verdict], ["failed", "not decided", "failed"]);
});

test("every outcome count adds up, overall and by language, for each stage", () => {
  const e = score((r) => (r.stage === "line_1" ? [NO, 0.6] : r.stage === "lines_1_2" ? [r.card_id!, 0.5] : perfect(r)));
  const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);
  for (const stage of ["line_1", "lines_1_2", "all_lines"]) {
    const { overall, en, "ta-en": taEn } = e.outcomes.clear[stage];
    assert.deepEqual([total(overall), total(en), total(taEn)], [12, 6, 6]);
  }
  assert.equal(e.outcomes.clear.line_1.overall.abstained, 12);
  assert.equal(e.outcomes.clear.lines_1_2.overall.right_unlocked, 12);
});

test("diagnostics: first lock, locks after line 1, observed change, English only", () => {
  const e = score((r) => {
    if (r.kind !== "clear") return perfect(r);
    if (r.card_id === "stack") return [r.stage === "line_1" ? "queue" : "stack", 0.85]; // locks early on the wrong one
    if (r.card_id === "loop") return ["loop", 0.5]; // never locks
    return r.stage === "line_1" ? [r.card_id!, 0.5] : perfect(r);
  });
  const { diagnostics } = e;
  assert.equal(diagnostics.right_locks_after_line_1, 0);
  const first = (id: string) => diagnostics.first_lock.find((x) => x.card_id === id);
  assert.deepEqual(first("stack"), { card_id: "stack", stage: "line_1", on_the_right_concept: false });
  assert.deepEqual(first("loop"), { card_id: "loop", stage: null, on_the_right_concept: null });
  assert.deepEqual(first("queue"), { card_id: "queue", stage: "lines_1_2", on_the_right_concept: true });
  const change = diagnostics.observed_log_odds_change.find((x) => x.card_id === "queue")!;
  assert.ok(Math.abs(change.line_1_to_lines_1_2! - Math.log(9)) < 1e-9);
  assert.equal(change.lines_1_2_to_all_lines, 0);
  assert.deepEqual(diagnostics.english_only_comparison.clear, { examples: 6, answered: 6, prism_right: 6, baseline_right: 0 });
  assert.equal(diagnostics.english_only_comparison.clear_and_pair.examples, 12);
});

// ---- First wrong lock ----

const prefixes = (id: string, one: Belief, two: Belief, all: Belief): Script => (r) =>
  r.kind === "clear" && r.card_id === id ? { line_1: one, lines_1_2: two, all_lines: all }[r.stage] : perfect(r);
const firstWrong = (script: Script) => {
  const { first_wrong_lock: f } = score(script);
  return { ...f, stack: f.entries.find((e) => e.card_id === "stack")! };
};

test("first wrong lock: an early one is counted at its prefix, apart from where it ended", () => {
  const f = firstWrong(prefixes("stack", ["queue", 0.85], ["queue", 0.95], ["stack", 0.9]));
  assert.deepEqual(f.counts.overall, { line_1: 1, lines_1_2: 0, all_lines: 0, never: 11, not_known: 0 });
  assert.deepEqual(f.counts.en, { line_1: 1, lines_1_2: 0, all_lines: 0, never: 5, not_known: 0 });
  assert.deepEqual(f.counts["ta-en"], { line_1: 0, lines_1_2: 0, all_lines: 0, never: 6, not_known: 0 });
  assert.deepEqual(f.stack, { card_id: "stack", language: "en", first_wrong_lock: "line_1", locked_on: "queue", final_outcome: "right_locked" });
  assert.equal(f.final_outcome_after_an_early_wrong_lock.right_locked, 1);
});

test("first wrong lock: a right lock before it does not hide it", () => {
  const f = firstWrong(prefixes("stack", ["stack", 0.9], ["queue", 0.9], ["queue", 0.9]));
  assert.equal(f.stack.first_wrong_lock, "lines_1_2");
  assert.equal(f.final_outcome_after_an_early_wrong_lock.wrong_locked, 1);
});

test("first wrong lock: one that only appears with all lines is not an early one", () => {
  const f = firstWrong(prefixes("stack", ["stack", 0.5], ["stack", 0.5], ["queue", 0.9]));
  assert.equal(f.stack.first_wrong_lock, "all_lines");
  assert.deepEqual(Object.values(f.final_outcome_after_an_early_wrong_lock).reduce((a, b) => a + b, 0), 0);
});

test("first wrong lock: wrong but unlocked, and sure of not enough yet, are not locks", () => {
  const f = firstWrong(prefixes("stack", ["queue", 0.79], [NO, 0.99], ["queue", 0.5]));
  assert.equal(f.stack.first_wrong_lock, "never");
  assert.equal(f.stack.locked_on, null);
  assert.equal(firstWrong(prefixes("stack", ["queue", 0.8], [NO, 0.99], ["stack", 0.9])).stack.first_wrong_lock, "line_1");
});

test("first wrong lock: a missing prefix is not known, never a guess", () => {
  for (const gap of ["error", "not sent"] as const) {
    assert.equal(firstWrong(prefixes("stack", gap, ["queue", 0.9], ["stack", 0.9])).stack.first_wrong_lock, "not_known");
    assert.equal(firstWrong(prefixes("stack", ["stack", 0.5], ["stack", 0.5], gap)).stack.first_wrong_lock, "not_known");
  }
  const f = firstWrong(prefixes("stack", ["queue", 0.9], ["stack", 0.9], "error"));
  assert.deepEqual([f.stack.first_wrong_lock, f.stack.final_outcome], ["line_1", "error"]);
});

test("first wrong lock: no pass mark moves, even if every explanation starts with one", () => {
  const everyone: Script = (r) => (r.kind === "clear" && r.stage !== "all_lines" ? [wrong(r.card_id!), 0.95] : perfect(r));
  const e = score(everyone);
  assert.equal(e.first_wrong_lock.counts.overall.line_1, 12);
  assert.equal(e.first_wrong_lock.final_outcome_after_an_early_wrong_lock.right_locked, 12);
  assert.deepEqual([e.idea, e.three_piles], [score(perfect).idea, score(perfect).three_piles]);
});

test("nearest rank", () => {
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => n - i);
  assert.equal(nearestRank(upTo(20), 95), 19);
  assert.equal(nearestRank(upTo(100), 95), 95);
  assert.equal(nearestRank(upTo(47), 95), 45);
  assert.equal(nearestRank(upTo(47), 50), 24);
  assert.equal(nearestRank([7], 95), 7);
  assert.equal(nearestRank([], 95), null);
});
