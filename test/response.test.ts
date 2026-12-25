import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocked } from "../src/core/belief.ts";
import { InvalidResponse, parseBeliefResponse } from "../src/sarvam/prism.ts";
import { optionIds, reply } from "./helpers.ts";

type Reply = ReturnType<typeof reply> & Record<string, any>;
const base = (): Reply => reply("stack", 0.88);
const parse = (json: unknown) => parseBeliefResponse(json, optionIds);

const BAD: [string, string, (r: any) => unknown][] = [
  ["a missing id", "an option is missing", (r) => (delete r.answers.concept.probabilities.queue, r)],
  ["an extra id", "there is an extra option", (r) => ((r.answers.concept.probabilities.graph = 0), r)],
  [
    "one id swapped for another",
    "an option is missing",
    (r) => {
      const p = r.answers.concept.probabilities;
      p.graph = p.queue;
      delete p.queue;
      return r;
    },
  ],
  ["NaN", "a probability is not a number", (r) => ((r.answers.concept.probabilities.queue = NaN), r)],
  ["Infinity", "a probability is not a number", (r) => ((r.answers.concept.probabilities.queue = Infinity), r)],
  ["Infinity written as 1e999", "a probability is not a number", (r) => JSON.parse(JSON.stringify(r).replace(/"queue":[\d.e-]+/, '"queue":1e999'))],
  ["a negative value", "a probability is outside 0 to 1", (r) => ((r.answers.concept.probabilities.queue = -0.01), r)],
  ["a value above 1", "a probability is outside 0 to 1", (r) => ((r.answers.concept.probabilities.stack = 1.001), r)],
  ["a number as text", "a probability is not a number", (r) => ((r.answers.concept.probabilities.stack = "0.88"), r)],
  ["null as a value", "a probability is not a number", (r) => ((r.answers.concept.probabilities.stack = null), r)],
  ["true as a value", "a probability is not a number", (r) => ((r.answers.concept.probabilities.stack = true), r)],
  ["a sum that is too low", "the probabilities do not add up to 1", (r) => ((r.answers.concept.probabilities.stack = 0.86), r)],
  ["a sum that is too high", "the probabilities do not add up to 1", (r) => ((r.answers.concept.probabilities.stack = 0.9), r)],
  ["a choice that is not the highest", "the choice is not the highest option", (r) => ((r.answers.concept.choice = "queue"), r)],
  ["a choice that is not an option", "the choice is not an option", (r) => ((r.answers.concept.choice = "graph"), r)],
  ["a choice inherited from Object", "the choice is not an option", (r) => ((r.answers.concept.choice = "constructor"), r)],
  ["no choice", "the choice is not an option", (r) => (delete r.answers.concept.choice, r)],
  ["a wrong answer type", "the answer type is not choice", (r) => ((r.answers.concept.type = "boolean"), r)],
  ["no concept answer", "answers.concept is missing", (r) => (delete r.answers.concept, r)],
  ["no answers", "answers is missing", (r) => (delete r.answers, r)],
  ["probabilities as a list", "probabilities is missing", (r) => ((r.answers.concept.probabilities = [0.88, 0.12]), r)],
  ["no usage", "usage is missing", (r) => (delete r.usage, r)],
  ["negative tokens", "input_tokens is not a whole number", (r) => ((r.usage.input_tokens = -1), r)],
  ["part of a token", "input_tokens is not a whole number", (r) => ((r.usage.input_tokens = 1.5), r)],
  ["tokens as text", "input_tokens is not a whole number", (r) => ((r.usage.input_tokens = "600"), r)],
  ["null", "the reply object is missing", () => null],
  ["a list", "the reply object is missing", () => []],
];

for (const [why, reason, damage] of BAD) {
  test(`rejected: ${why}`, () => {
    assert.throws(
      () => parse(damage(base())),
      (error: unknown) => error instanceof InvalidResponse && error.reason === reason,
    );
  });
}

test("a valid reply comes back with its raw probabilities unchanged", () => {
  const answer = parse(base());
  assert.deepEqual(answer.probabilities, base().answers.concept.probabilities);
  assert.equal(answer.choice, "stack");
  assert.equal(answer.inputTokens, 600);
});

test("rounded values are accepted and are not rescaled", () => {
  const json = base();
  const p = json.answers.concept.probabilities as Record<string, number>;
  for (const id of optionIds) p[id] = id === "stack" ? 0.9 : 0.01; // adds up to 1.02
  assert.throws(() => parse(json), InvalidResponse);
  p.stack = 0.89; // adds up to 1.01
  assert.equal(parse(json).probabilities.stack, 0.89);
  p.stack = 0.87; // adds up to 0.99
  assert.equal(parse(json).probabilities.stack, 0.87);
  for (const justOutside of [0.8902, 0.8698]) {
    p.stack = justOutside; // adds up to 1.0102, then 0.9898
    assert.throws(() => parse(json), InvalidResponse);
  }
});

test("a choice within 0.0001 of the highest is accepted, further away is not", () => {
  const json = reply("stack", 0.45) as Reply;
  const p = json.answers.concept.probabilities as Record<string, number>;
  p.queue = 0.4501;
  p.stack = 0.45;
  for (const id of optionIds) if (id !== "queue" && id !== "stack") p[id] = 0.0999 / 11;
  assert.equal(parse(json).choice, "stack");
  p.queue = 0.4503;
  assert.throws(() => parse(json), InvalidResponse);
});

test("a high confidence with a raw probability below 0.80 does not lock", () => {
  const answer = parse(reply("stack", 0.79, { confidence: 0.99 }));
  assert.equal(answer.confidence, 0.99);
  assert.equal(isLocked(answer.probabilities, 0.8), false);
});

test("the documented rescaling: 0.80 shows as about 0.783, and still locks", () => {
  const confidence = (0.8 - 1 / 13) / (1 - 1 / 13);
  assert.equal(confidence.toFixed(3), "0.783");
  assert.equal(isLocked(parse(reply("stack", 0.8, { confidence })).probabilities, 0.8), true);
});

test("confidence is optional and a strange one is ignored", () => {
  const json = base() as any;
  delete json.answers.concept.confidence;
  assert.equal(parse(json).confidence, null);
  json.answers.concept.confidence = "very";
  assert.equal(parse(json).confidence, null);
});

test("a rejection never quotes the reply", () => {
  const json = base() as any;
  json.answers.concept.probabilities["SECRET TEXT"] = 0;
  assert.throws(() => parse(json), (error: Error) => !error.message.includes("SECRET"));
});
