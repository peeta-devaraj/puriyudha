// Who wrote the explanations, which explanations they were, and run 2 keeping both.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Entry } from "../src/core/types.ts";
import { inputSha256, readInput } from "../src/runner/input.ts";
import { deck, failure, fakeEntries, fakeProject, lastReceipt, perfect, RUN_1, RUN_2, start } from "./helpers.ts";
import type { Project } from "./helpers.ts";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const written = (project: Project) =>
  [project.ledger, ...project.receipts()].filter(existsSync).map((f) => readFileSync(f, "utf8")).concat(project.output).join("\n");

// ---- Provenance ----

const NOT_A_DECLARATION: [string, unknown][] = [
  ["missing", undefined], // JSON drops the field
  ["null", null],
  ["empty", ""],
  ["the template's placeholder", "OWNER TO CHOOSE"],
  ["another case", "Human-authored"],
  ["extra spaces", " human-authored "],
  ["a near miss", "human authored"],
  ["a short form", "ai-assisted"],
  ["a claim we do not offer", "owner-authored"],
  ["both at once", "human-authored, ai-assisted-development"],
  ["true", true],
  ["a list", ["human-authored"]],
  ["a word every object knows", "constructor"],
];

for (const [why, provenance] of NOT_A_DECLARATION) {
  test(`provenance is refused, and nothing is sent: ${why}`, async () => {
    const project = fakeProject();
    project.writeEntries(project.entries, provenance);
    if (provenance === undefined) {
      writeFileSync(join(project.root, "fixtures", "owner-explanations.json"), JSON.stringify({ entries: project.entries }));
    }
    const { calls, exitCode } = await start(project, RUN_1);
    assert.equal(calls.length, 0);
    assert.equal(exitCode, 1);
    assert.equal(existsSync(project.ledger), false);
    assert.match(project.output.join("\n"), /must declare its provenance as exactly human-authored or ai-assisted-development/);

    project.output.length = 0;
    await start(project, []);
    assert.match(project.output.join("\n"), /Explanations: not ready/);
    assert.match(project.output.join("\n"), /Provenance: not declared/);
  });
}

test("a declaration on the entries does not stand in for one on the file", () => {
  const entries = fakeEntries().map((e) => ({ ...e, provenance: "human-authored" }));
  assert.equal(readInput({ entries }).provenance, null);
});

test("both declarations are accepted and recorded in the receipt and the ledger", async () => {
  for (const provenance of ["human-authored", "ai-assisted-development"]) {
    const project = fakeProject();
    project.writeEntries(project.entries, provenance);
    assert.equal((await start(project, RUN_1)).calls.length, 47);
    const { input } = lastReceipt(project);
    assert.deepEqual(Object.keys(input), ["provenance", "provenance_note", "sha256", "same_as_run_1"]);
    assert.equal(input.provenance, provenance);
    assert.equal(input.sha256, inputSha256(project.entries));
    assert.equal(input.same_as_run_1, null);
    const first = JSON.parse(readFileSync(project.ledger, "utf8").split("\n")[0]);
    assert.deepEqual([first.type, first.provenance, first.input_sha256], ["run_start", provenance, input.sha256]);
  }
});

test("AI-assisted input is never presented as the owner's or as human writing", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  await start(project, []); // the dry run prints about it too
  const text = written(project);
  assert.match(text, /AI-assisted development input, not owner-authored/);
  assert.match(text, /not evidence about human explanations or about learning in either language/);
  assert.doesNotMatch(text.replaceAll("not owner-authored", ""), /human-authored|owner-authored|owner's|"owner"/i);
});

test("the results are printed next to what they were measured on", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  const results = project.output.findIndex((line) => line.startsWith("Results on ai-assisted-development input."));
  assert.ok(results >= 0 && results < project.output.findIndex((line) => line.startsWith("IDEA:")));
});

// ---- The input hash ----

const altered = (change: (entries: Entry[]) => unknown): string => {
  const entries = fakeEntries();
  change(entries);
  return inputSha256(entries);
};
const original = inputSha256(fakeEntries());

test("the hash is the documented one", () => {
  const rows = fakeEntries().map((e) => JSON.stringify([e.kind, e.card_id, e.language, e.lines])).sort();
  assert.equal(original, sha256(JSON.stringify(rows)));
  assert.match(original, /^[0-9a-f]{64}$/);
});

test("file layout, key order, entry order, labels and provenance do not change the hash", () => {
  const entries = fakeEntries();
  const relaid = JSON.stringify(
    {
      entries: entries.toReversed().map(({ lines, kind, language, card_id }) => ({ lines, group: "renamed", kind, language, card_id })),
      provenance: "human-authored",
    },
    null,
    7,
  );
  assert.equal(inputSha256(readInput(JSON.parse(relaid)).entries), original);
  assert.equal(inputSha256(readInput({ provenance: "ai-assisted-development", entries }).entries), original);
});

const CHANGES: [string, (entries: Entry[]) => unknown][] = [
  ["one letter", (e) => (e[4].lines[1] = e[4].lines[1].replace("w", "W"))],
  ["a space at the end", (e) => (e[4].lines[1] += " ")],
  ["two lines swapped", (e) => e[4].lines.reverse()],
  ["one line split in two", (e) => (e[4].lines = [...e[4].lines[0].split(" ").slice(0, 2), ...e[4].lines.slice(1)])],
  ["one line removed", (e) => e[4].lines.pop()],
  ["the texts of two cards swapped", (e) => ([e[1].lines, e[4].lines] = [e[4].lines, e[1].lines])],
  ["the language of a vague entry", (e) => (e.at(-1)!.language = "ta-en")],
  ["an entry removed", (e) => e.pop()],
];
for (const [why, change] of CHANGES) test(`the hash changes with ${why}`, () => assert.notEqual(altered(change), original));

test("Tamil text is hashed as the exact text that is sent", () => {
  const composed = altered((e) => (e[0].lines[0] = "கொ".normalize("NFC")));
  assert.equal(composed, altered((e) => (e[0].lines[0] = "கொ".normalize("NFC"))));
  assert.notEqual(composed, altered((e) => (e[0].lines[0] = "கொ".normalize("NFD"))));
});

test("only the hash of the whole set is written, never of one line or one entry", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  const text = written(project);
  assert.ok(text.includes(original));
  for (const entry of project.entries) {
    const parts = [...entry.lines, entry.lines.join("\n"), entry.lines.join(" "), JSON.stringify(entry.lines), JSON.stringify([entry.kind, entry.card_id, entry.language, entry.lines])];
    for (const part of parts) assert.ok(!text.includes(sha256(part)) && !text.includes(part));
  }
});

// ---- Run 2 keeps run 1's examples ----

const rewordDeck = (p: Project) =>
  p.writeDeck(deck.map((c) => ({ ...c, description_approved: true, listener_description: c.id === "loop" ? `${c.listener_description} at last` : c.listener_description })));
const stopsAt = (n: number): typeof perfect => (seen) => (seen.number === n ? failure(402) : perfect(seen));

for (const [how, behave] of [["complete", perfect], ["incomplete", stopsAt(10)]] as const) {
  test(`after ${how === "complete" ? "a complete" : "an incomplete"} run 1, changed or relabelled examples are refused`, async () => {
    const project = fakeProject();
    await start(project, RUN_1, behave);
    rewordDeck(project);
    const ledger = readFileSync(project.ledger, "utf8");

    const changed = structuredClone(project.entries);
    changed[7].lines[2] += "x";
    project.writeEntries(changed);
    assert.equal((await start(project, RUN_2)).calls.length, 0);
    assert.match(project.output.join("\n"), /Run 2 must use the same explanations as run 1, and these have changed/);

    project.writeEntries(project.entries, "human-authored");
    assert.equal((await start(project, RUN_2)).calls.length, 0);
    assert.match(project.output.join("\n"), /Run 1 was declared ai-assisted-development, and run 2 cannot relabel it/);
    assert.equal(readFileSync(project.ledger, "utf8"), ledger, "a refusal writes nothing");

    project.writeEntries(project.entries.toReversed()); // the same examples in another file order
    assert.equal((await start(project, RUN_2)).calls.length, 47);
    assert.equal(lastReceipt(project).input.same_as_run_1, true);
    assert.equal(lastReceipt(project).input.sha256, original);
  });
}

test("if only the smoke call was sent, run 1 may start again with other examples, and run 2 follows those", async () => {
  const project = fakeProject();
  await start(project, RUN_1, stopsAt(1));
  project.entries[7].lines[2] += "x";
  project.writeEntries(project.entries, "human-authored");
  assert.equal((await start(project, RUN_1)).calls.length, 47);
  rewordDeck(project);
  assert.equal((await start(project, RUN_2)).calls.length, 47);
  assert.equal(lastReceipt(project).input.provenance, "human-authored");
});
