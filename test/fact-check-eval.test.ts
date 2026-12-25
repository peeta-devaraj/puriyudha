// The offline set for a checker that doesn't exist yet: is it complete, balanced and
// frozen, does it follow the game's own rules, and is it really used by nothing?
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { admitLines } from "../src/core/guard.ts";
import { looksLikeInstruction } from "../src/core/instructions.ts";
import { isTooLong, tidyLine } from "../src/core/lines.ts";
import { card, deck, PROJECT } from "./helpers.ts";

type Item = { id: string; split: "development" | "held_out"; card_id: string; kind: string; language: "en" | "ta-en"; point: number; expected: string; lines: string[]; evidence: number | null; note?: string };
const read = (...path: string[]) => readFileSync(join(PROJECT, ...path), "utf8");
const bytes = read("fixtures", "fact-check-eval.json");
const set = JSON.parse(bytes) as { provenance: string; labels: string[]; items: Item[] };
const { items } = set;
const count = (chosen: Item[], key: keyof Item) => Object.fromEntries([...new Set(chosen.map((item) => item[key]))].sort().map((value) => [value, chosen.filter((item) => item[key] === value).length]));
const held = items.filter((item) => item.split === "held_out");

test("every item is complete, and evidence is given exactly when a line must be shown", () => {
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  for (const item of items) {
    assert.ok(card(item.card_id).key_points[item.point - 1], item.id);
    assert.ok(card(item.card_id).key_points_approved, item.id);
    assert.ok(set.labels.includes(item.expected), item.id);
    assert.equal(item.evidence !== null, item.expected === "said" || item.expected === "contradicted", item.id);
    if (item.evidence !== null) assert.ok(item.lines[item.evidence - 1], item.id);
    if (item.language === "ta-en") assert.ok(item.note, `${item.id} needs its meaning in English`);
    assert.equal({ clear: "said", false: "contradicted", missing: "not_said", vague: "not_sure", order: "not_said" }[item.kind], item.expected, item.id);
  }
});
test("it covers every card and label in both languages, and the held-out part is the larger one", () => {
  assert.deepEqual([items.length, held.length], [52, 34]);
  assert.equal(new Set(items.map((item) => item.card_id)).size, deck.length);
  assert.deepEqual(count(held, "expected"), { contradicted: 9, not_said: 9, not_sure: 8, said: 8 });
  assert.deepEqual(count(held, "language"), { en: 17, "ta-en": 17 });
  for (const label of set.labels) for (const language of ["en", "ta-en"]) assert.ok(held.some((item) => item.expected === label && item.language === language), `${label} ${language}`);
});
test("no card is in both parts, so nothing learned from one helps with the other", () => {
  const cardsIn = (split: Item["split"]) => new Set(items.filter((item) => item.split === split).map((item) => item.card_id));
  assert.equal(cardsIn("development").intersection(cardsIn("held_out")).size, 0);
});
test("every line could really have reached her: short, tidy, and without a forbidden word", () => {
  for (const { id, card_id, lines } of items) {
    assert.deepEqual(admitLines(lines, card(card_id)).admitted, lines, id);
    for (const line of lines) assert.ok(tidyLine(line) === line && !isTooLong(line) && !looksLikeInstruction(line, deck), id);
  }
});
test("no line repeats another, the rubric's examples, or anything she has already been asked", () => {
  const lines = items.flatMap((item) => item.lines);
  assert.equal(new Set(lines).size, lines.length);
  const known = ["docs/KEY_POINT_RUBRIC.md", "fixtures/synthetic.json", "fixtures/recorded-round.json", "fixtures/computer-voices.json", "evidence/live-trial-1/trial.json"].map((file) => read(...file.split("/"))).join("\n").toLowerCase();
  for (const line of lines) assert.ok(!known.includes(line.toLowerCase().replace(/[.!?]$/, "")), line);
});
test("it is labelled as AI-assisted, and frozen", () => {
  assert.equal(set.provenance, "ai-assisted-development");
  assert.ok(read("docs", "FACT_CHECK_EVAL.md").includes(createHash("sha256").update(bytes).digest("hex")));
});
test("nothing in the game or its scripts reads it, and no checker exists", () => {
  for (const folder of ["src", "scripts"]) {
    for (const file of readdirSync(join(PROJECT, folder), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"))) {
      assert.ok(!read(folder, file).includes("fact-check-eval"), file);
    }
  }
});
