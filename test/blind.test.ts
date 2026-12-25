// The blind rule: for the same admitted lines and the same deck, the request is
// byte-for-byte identical whichever card is secret.
import assert from "node:assert/strict";
import { test } from "node:test";
import { settingsFingerprint } from "../src/config.ts";
import { admitLines } from "../src/core/guard.ts";
import type { Card } from "../src/core/types.ts";
import { buildBeliefRequest, callPrism, RequestRefused, toCandidates } from "../src/sarvam/prism.ts";
import { candidates, card, deck, fakePrism, fakeProject, KEY, ok, reply, RUN_1, start } from "./helpers.ts";

const LINES = ["Zed goes blue when it rains", "Then zed goes green", "நல்ல zed dhaan"];

// Everything that leaves the machine, apart from the key itself.
async function capture(lines: string[], secret: Card, cards: readonly Card[] = deck): Promise<string> {
  const { admitted } = admitLines(lines, secret);
  const { calls, fetchImpl } = fakePrism([], () => ok(reply("stack", 0.9)));
  await callPrism(buildBeliefRequest(admitted, toCandidates(cards)), {
    fetchImpl,
    key: KEY,
    timeoutMs: 1_000,
    beforeAttempt: () => {},
  });
  assert.equal(calls.length, 1);
  const { method, headers, body, redirect } = calls[0].init;
  const shown = Object.entries(headers as Record<string, string>).map(([name, value]) => [name, value === KEY ? "(key)" : value]);
  return JSON.stringify({ url: calls[0].url, method, headers: shown, redirect, body });
}

test("all 12 secrets give one identical request", async () => {
  const requests = await Promise.all(deck.map((secret) => capture(LINES, secret)));
  assert.equal(requests.length, 12);
  assert.equal(new Set(requests).size, 1);
  assert.match(requests[0], /https:\/\/api\.sarvam\.ai\/v2\/systemone/);
});

test("the check above can fail: a leaked card id would be noticed", async () => {
  const leaky = deck.map((secret) => buildBeliefRequest([...LINES, secret.id], candidates));
  assert.equal(new Set(leaky).size, 12);
});

test("deck order does not change the request or the fingerprint", async () => {
  const expected = await capture(LINES, deck[0]);
  const orders = [deck.toReversed(), [...deck.slice(5), ...deck.slice(0, 5)], deck.toSorted((a, b) => a.name_ta.localeCompare(b.name_ta))];
  for (const cards of orders) {
    assert.equal(await capture(LINES, deck[0], cards), expected);
    assert.equal(settingsFingerprint(toCandidates(cards)), settingsFingerprint(candidates));
  }
  // Even candidates handed over in the wrong order come out in the fixed one.
  assert.equal(buildBeliefRequest(LINES, candidates.toReversed()), buildBeliefRequest(LINES, candidates));
});

test("there are 13 options, sorted by id, each with an id and a description only", () => {
  assert.equal(candidates.length, 13);
  assert.deepEqual(candidates.map((c) => c.id), candidates.map((c) => c.id).toSorted());
  assert.ok(candidates.some((c) => c.id === "not_enough_yet"));
  for (const candidate of candidates) assert.deepEqual(Object.keys(candidate), ["id", "listener_description"]);
});

test("the request is exactly the documented shape and nothing else", () => {
  const body = JSON.parse(buildBeliefRequest(LINES, candidates));
  assert.deepEqual(body, {
    model: "sarvam-prism",
    state: { heard_so_far: LINES },
    questions: {
      concept: {
        type: "choice",
        instructions: "A speaker is describing one concept without naming it. Which concept do these lines describe?",
        criteria: Object.fromEntries([
          ...deck.map((c) => [c.id, c.listener_description]),
          ["not_enough_yet", "The lines do not yet separate one concept from the others"],
        ]),
      },
    },
  });
});

test("private card fields never reach the request, even when smuggled into the candidates", () => {
  const marked = deck.map((c) => ({
    ...c,
    name_en: "MARK-name",
    name_ta: "MARK-tamil",
    variants: ["MARK-variant"],
    group: "MARK-group",
    forbidden: ["MARK-forbidden"],
    key_points: ["MARK-point"],
    source_url: "MARK-source",
  }));
  const viaCandidates = buildBeliefRequest(LINES, toCandidates(marked));
  const viaWholeCards = buildBeliefRequest(LINES, [...marked, candidates.find((c) => c.id === "not_enough_yet")!]);
  for (const body of [viaCandidates, viaWholeCards]) {
    assert.doesNotMatch(body, /MARK|forbidden|key_point|source|approved|group|variant|name_/);
    assert.equal(body, buildBeliefRequest(LINES, candidates));
  }
});

test("the builder has no parameter through which a secret could enter", () => {
  assert.equal(buildBeliefRequest.length, 2);
  assert.equal(toCandidates.length, 1);
  const withExtra = (buildBeliefRequest as (...args: unknown[]) => string)(LINES, candidates, card("stack"), { secret: "stack" });
  assert.equal(withExtra, buildBeliefRequest(LINES, candidates));
});

test("a dropped line leaves no trace, wherever it was", async () => {
  const secret = card("stack");
  const clean = await capture(LINES, secret);
  for (let position = 0; position <= LINES.length; position++) {
    const spoken = LINES.toSpliced(position, 0, "obviously it is a stack");
    assert.equal(await capture(spoken, secret), clean, `position ${position}`);
  }
});

test("in a whole run, moving the secret to other entries changes no request", async () => {
  const bodies = async (rotate: number) => {
    const project = fakeProject();
    // Swap which card each clear and pair text belongs to, inside each slot type, keeping the texts in place.
    const texts = project.entries.map((e) => e.lines);
    for (const [kind, language] of [["clear", "ta-en"], ["clear", "en"], ["pair", "en"]] as const) {
      const slots = project.entries.filter((e) => e.kind === kind && e.language === language);
      const ids = slots.map((e) => e.card_id);
      slots.forEach((e, i) => (e.card_id = ids[(i + rotate) % ids.length]));
    }
    assert.deepEqual(project.entries.map((e) => e.lines), texts);
    project.writeEntries(project.entries);
    const { calls } = await start(project, RUN_1, () => ok(reply("stack", 0.5)));
    return calls.map((c) => c.body);
  };
  const [before, after] = [await bodies(0), await bodies(1)];
  assert.equal(before.length, 47);
  assert.deepEqual(after, before);
});

test("too many lines, long lines, big bodies and empty requests are refused", () => {
  const refused = (lines: string[], options = candidates) =>
    assert.throws(() => buildBeliefRequest(lines, options), RequestRefused);
  refused([]);
  refused(Array(6).fill("one more"));
  refused(["x".repeat(201)]);
  refused(["ok"], candidates.map((c) => ({ ...c, listener_description: "அ".repeat(250) })));
  refused([7 as unknown as string]);
  assert.ok(buildBeliefRequest(Array(5).fill("x".repeat(200)), candidates));
  assert.ok(buildBeliefRequest(Array(5).fill("அ".repeat(200)), candidates));
});

test("the 8,000 byte limit counts UTF-8 bytes and is exact", () => {
  const base = Buffer.byteLength(buildBeliefRequest(["x"], [{ id: "a", listener_description: "" }]), "utf8");
  const at = (bytes: number) => [{ id: "a", listener_description: "x".repeat(bytes - base) }];
  assert.equal(Buffer.byteLength(buildBeliefRequest(["x"], at(8_000)), "utf8"), 8_000);
  assert.throws(() => buildBeliefRequest(["x"], at(8_001)), RequestRefused);
});
