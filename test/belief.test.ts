import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocked, normalisedEntropy, observedLogOddsChange, topOption, tornPair } from "../src/core/belief.ts";
import { outcomeWithoutTarget, outcomeWithTarget, TARGET_OUTCOMES, VAGUE_OUTCOMES } from "../src/core/outcomes.ts";
import type { Probabilities } from "../src/core/types.ts";
import { optionIds, reply } from "./helpers.ts";

const T = 0.8;
const belief = (id: string, p: number): Probabilities => reply(id, p).answers.concept.probabilities;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("entropy is 0 when certain and 1 when evenly spread, with 13 options", () => {
  assert.equal(optionIds.length, 13);
  near(normalisedEntropy(belief("stack", 1)), 0);
  near(normalisedEntropy(belief("stack", 1 / 13)), 1);
  near(normalisedEntropy({ a: 0.5, b: 0.5 }), 1);
});

test("entropy stays between 0 and 1, and falls as she becomes surer", () => {
  let last = 1.000001;
  for (const p of [1 / 13, 0.2, 0.4, 0.6, 0.8, 0.95, 1]) {
    const entropy = normalisedEntropy(belief("stack", p));
    assert.ok(entropy >= 0 && entropy <= 1 && entropy < last);
    last = entropy;
  }
  near(normalisedEntropy(Object.fromEntries(optionIds.map((id) => [id, 0.077]))), 1); // rounded, adds up to 1.001
});

test("she locks at exactly the threshold and not just below it", () => {
  assert.equal(isLocked({ stack: 0.8, queue: 0.2 }, T), true);
  assert.equal(isLocked({ stack: 0.7999, queue: 0.2001 }, T), false);
});

test("she never locks on not_enough_yet", () => {
  assert.equal(isLocked({ not_enough_yet: 1, stack: 0 }, T), false);
  assert.equal(isLocked(belief("not_enough_yet", 0.99), T), false);
});

test("a tie is flagged, and not_enough_yet wins it", () => {
  assert.deepEqual(topOption({ stack: 0.4, queue: 0.4, loop: 0.2 }), { id: "queue", probability: 0.4, tied: true });
  assert.equal(topOption({ stack: 0.5, not_enough_yet: 0.5 }).id, "not_enough_yet");
  assert.throws(() => topOption({}));
});

test("she is torn only between two concepts that are both above the floor", () => {
  assert.deepEqual(tornPair({ stack: 0.41, queue: 0.46, loop: 0.13 }), ["queue", "stack"]);
  assert.deepEqual(tornPair({ stack: 0.3, queue: 0.31, loop: 0.39 }), ["loop", "queue"]);
  assert.equal(tornPair({ stack: 0.6, queue: 0.25, loop: 0.15 }), null);
  assert.equal(tornPair({ stack: 0.45, not_enough_yet: 0.45, loop: 0.1 }), null);
  assert.deepEqual(tornPair({ stack: 0.6, queue: 0.2, loop: 0.2 }, 0.1), ["stack", "loop"]);
});

test("the observed change is finite at 0 and 1, and has the right sign", () => {
  const up = observedLogOddsChange({ stack: 0 }, { stack: 1 }, "stack");
  assert.ok(Number.isFinite(up) && up > 0);
  near(observedLogOddsChange({ stack: 1 }, { stack: 0 }, "stack"), -up);
  near(up, 2 * Math.log(0.999 / 0.001));
  near(observedLogOddsChange({ stack: 0.5 }, { stack: 0.5 }, "stack"), 0);
  near(observedLogOddsChange({ stack: 0.5 }, { stack: 0.8 }, "stack"), Math.log(4));
  assert.throws(() => observedLogOddsChange({ stack: 0.5 }, { queue: 0.5 }, "stack"));
});

// ---- Outcomes ----

test("each outcome with a target is reached by its own example", () => {
  const examples: [string, Probabilities | null][] = [
    ["right_locked", belief("stack", 0.85)],
    ["right_unlocked", belief("stack", 0.5)],
    ["wrong_locked", belief("queue", 0.85)],
    ["wrong_unlocked", belief("queue", 0.5)],
    ["abstained", belief("not_enough_yet", 0.5)],
    ["error", null],
  ];
  assert.deepEqual(examples.map(([name]) => name), [...TARGET_OUTCOMES]);
  for (const [name, p] of examples) assert.equal(outcomeWithTarget(p, "stack", T), name);
});

test("each outcome without a target is reached by its own example", () => {
  assert.deepEqual([...VAGUE_OUTCOMES], ["false_lock", "no_lock", "error"]);
  assert.equal(outcomeWithoutTarget(belief("queue", 0.85), T), "false_lock");
  assert.equal(outcomeWithoutTarget(belief("queue", 0.5), T), "no_lock");
  assert.equal(outcomeWithoutTarget(belief("not_enough_yet", 0.95), T), "no_lock");
  assert.equal(outcomeWithoutTarget(null, T), "error");
});

test("an error is never an abstention, and a sure 'not enough yet' is never a lock", () => {
  assert.equal(outcomeWithTarget(null, "not_enough_yet", T), "error");
  assert.equal(outcomeWithTarget(belief("not_enough_yet", 0.99), "stack", T), "abstained");
});

test("a tie at the top is not credited to the target", () => {
  assert.equal(outcomeWithTarget({ queue: 0.4, stack: 0.4, loop: 0.2 }, "queue", T), "wrong_unlocked");
  assert.equal(outcomeWithTarget({ queue: 0.4, not_enough_yet: 0.4, loop: 0.2 }, "queue", T), "abstained");
});

test("every result fits exactly one outcome, checked by separate definitions", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const reached = new Set<string>();
  for (let i = 0; i < 5_000; i++) {
    const weights = optionIds.map(() => random() ** (1 + Math.floor(random() * 60)));
    const sum = weights.reduce((a, b) => a + b, 0);
    const p = Object.fromEntries(optionIds.map((id, j) => [id, weights[j] / sum]));
    const [first, second] = Object.entries(p).sort((a, b) => b[1] - a[1]);
    if (first[1] === second[1]) continue;
    const [top, value] = first;
    const definitions: Record<string, boolean> = {
      right_locked: top === "stack" && value >= T,
      right_unlocked: top === "stack" && value < T,
      wrong_locked: top !== "stack" && top !== "not_enough_yet" && value >= T,
      wrong_unlocked: top !== "stack" && top !== "not_enough_yet" && value < T,
      abstained: top === "not_enough_yet",
    };
    const fits = Object.keys(definitions).filter((name) => definitions[name]);
    assert.deepEqual(fits, [outcomeWithTarget(p, "stack", T)]);
    reached.add(fits[0]);
  }
  assert.equal(reached.size, 5);
});
