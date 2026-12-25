import assert from "node:assert/strict";
import { test } from "node:test";
import { baselineIsCorrect, rankBaseline } from "../src/core/baseline.ts";
import { buildBeliefRequest, toCandidates } from "../src/sarvam/prism.ts";
import { candidates, card, deck } from "./helpers.ts";

const LINES = ["the newest item goes out first", "the oldest item waits"];

test("it reads the same text and the same descriptions as the Prism request", () => {
  const sent = JSON.parse(buildBeliefRequest(LINES, candidates));
  const fromRequest = Object.entries(sent.questions.concept.criteria as Record<string, string>).map(
    ([id, listener_description]) => ({ id, listener_description }),
  );
  assert.deepEqual(rankBaseline(sent.state.heard_so_far, fromRequest), rankBaseline(LINES, candidates));
});

test("it ranks the 12 concepts and leaves out not_enough_yet", () => {
  const ranking = rankBaseline(LINES, candidates);
  assert.deepEqual(ranking.map((r) => r.id).sort(), deck.map((c) => c.id).sort());
});

test("it gives similarities, never probabilities", () => {
  const ranking = rankBaseline(LINES, candidates);
  for (const row of ranking) {
    assert.deepEqual(Object.keys(row), ["id", "similarity"]);
    assert.ok(row.similarity >= 0 && row.similarity <= 1 + 1e-9);
  }
  const sum = ranking.reduce((total, r) => total + r.similarity, 0);
  assert.ok(Math.abs(sum - 1) > 0.01, "similarities must not be rescaled to add up to 1");
});

// This also proves that no two descriptions are the same words in another order,
// which would make the baseline tie on both cards and flatter Prism.
test("each description is closest to itself, with similarity 1", () => {
  for (const { id, listener_description } of deck) {
    const ranking = rankBaseline([listener_description], candidates);
    assert.equal(ranking[0].id, id);
    assert.ok(Math.abs(ranking[0].similarity - 1) < 1e-9);
    assert.ok(baselineIsCorrect(ranking, id));
    assert.ok(!baselineIsCorrect(ranking, deck.find((c) => c.id !== id)!.id));
  }
});

test("it is reproducible: same answer every time, in any deck order", () => {
  const expected = JSON.stringify(rankBaseline(LINES, candidates));
  for (let i = 0; i < 20; i++) assert.equal(JSON.stringify(rankBaseline(LINES, candidates)), expected);
  assert.equal(JSON.stringify(rankBaseline(LINES, toCandidates(deck.toReversed()))), expected);
  assert.equal(JSON.stringify(rankBaseline(LINES, candidates.toReversed())), expected);
});

test("the numbers match a small example worked out by hand", () => {
  // Word "ab" gives the groups " ab", "ab " and " ab ". Both texts below share
  // "ab"; only the first also has "cd". Every shared group appears in 2 of 2
  // texts (weight 1), every other group in 1 of 2 (weight ln(3/2) + 1).
  const w = Math.log(3 / 2) + 1;
  const two = [
    { id: "x", listener_description: "ab cd" },
    { id: "y", listener_description: "ab ef" },
  ];
  const [first, second] = rankBaseline(["ab cd"], two);
  assert.deepEqual([first.id, second.id], ["x", "y"]);
  assert.ok(Math.abs(first.similarity - 1) < 1e-12);
  assert.ok(Math.abs(second.similarity - 3 / (3 + 3 * w * w)) < 1e-12);
});

test("all zeros and ties at the top are not correct", () => {
  const nothing = rankBaseline(["zqx vvk"], candidates);
  assert.ok(nothing.every((r) => r.similarity === 0));
  for (const { id } of deck) assert.equal(baselineIsCorrect(nothing, id), false);

  const twins = [
    { id: "a", listener_description: "the same words" },
    { id: "b", listener_description: "the same words" },
    { id: "c", listener_description: "other things" },
  ];
  const tied = rankBaseline(["the same words"], twins);
  assert.equal(tied[0].similarity, tied[1].similarity);
  assert.equal(baselineIsCorrect(tied, "a"), false);
  assert.equal(baselineIsCorrect(tied, "b"), false);
  assert.equal(baselineIsCorrect([], "a"), false);
});

test("Tamil text is handled, and scores nothing against English descriptions", () => {
  assert.ok(rankBaseline(["புதுசா வந்தது முதல்ல போகும்"], candidates).every((r) => r.similarity === 0));
  const tamil = [{ id: "a", listener_description: card("stack").name_ta }, { id: "b", listener_description: card("loop").name_ta }];
  assert.ok(baselineIsCorrect(rankBaseline([card("loop").name_ta], tamil), "b"));
});
