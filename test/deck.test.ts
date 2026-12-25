import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { deckProblems, parseDeck } from "../src/core/deck.ts";
import { findNames } from "../src/core/guard.ts";
import type { Card } from "../src/core/types.ts";
import { deck, PROJECT, readJson } from "./helpers.ts";

const copy = (): Card[] => structuredClone(deck);

test("the deck has the 12 cards in four groups of three", () => {
  const groups = Map.groupBy(deck, (c) => c.group);
  assert.deepEqual(
    [...groups.values()].map((cards) => cards.map((c) => c.id)),
    [
      ["overfitting", "underfitting", "data_leakage"],
      ["precision", "recall", "accuracy"],
      ["recursion", "loop", "dynamic_programming"],
      ["stack", "queue", "linked_list"],
    ],
  );
});

test("every description has 60 to 140 characters and no concept name from the deck", () => {
  for (const card of deck) {
    const length = [...card.listener_description].length;
    assert.ok(length >= 60 && length <= 140, `${card.id} has ${length}`);
    for (const other of deck) assert.deepEqual(findNames(card.listener_description, other), [], card.id);
  }
});

test("descriptions share one style: a single sentence with no closing full stop", () => {
  for (const { id, listener_description: text } of deck) assert.match(text, /^[A-Z][^.!?]+$/, id);
});

test("every source is a web page or is left to the owner", () => {
  for (const card of deck) assert.match(card.source_url, /^(https:\/\/\S+|OWNER TO ADD)$/);
});

test("a broken deck is refused", () => {
  const broken: [string, (cards: Card[]) => unknown][] = [
    ["not a list", () => ({})],
    ["a card is null", (c) => [null, ...c.slice(1)]],
    ["a card is missing", (c) => c.slice(1)],
    ["two cards share an id", (c) => ((c[1].id = c[0].id), c)],
    ["an id takes the reserved name", (c) => ((c[0].id = "not_enough_yet"), c)],
    ["an id is a number, which would jump the order", (c) => ((c[0].id = "7"), c)],
    ["a group has four cards", (c) => ((c[0].group = "scores"), c)],
    ["only two forbidden words", (c) => (c[0].forbidden.pop(), c)],
    ["only two key points", (c) => (c[0].key_points.pop(), c)],
    ["approval is the text 'true'", (c) => (((c[0] as unknown as Record<string, unknown>).description_approved = "true"), c)],
    ["a description is too short", (c) => ((c[0].listener_description = "A model does badly on new examples"), c)],
    ["a description is too long", (c) => ((c[0].listener_description = `A model ${"does badly ".repeat(14)}`), c)],
    [
      "a description names another card",
      (c) => ((c[0].listener_description = "A model does well on seen examples, much like a tall stack of old papers"), c),
    ],
    [
      "a description names a card in Tamil",
      (c) => ((c[0].listener_description = "A model does well on seen examples, much like a long லூப் of old papers"), c),
    ],
  ];
  for (const [why, change] of broken) {
    const raw = change(copy());
    assert.ok(deckProblems(raw).length > 0, why);
    assert.throws(() => parseDeck(raw), why);
  }
  assert.deepEqual(deckProblems(copy()), []);
});

test("the template has the 22 empty entries the work order lists", () => {
  const { entries, provenance } = readJson(join(PROJECT, "fixtures", "owner-explanations.template.json"));
  assert.equal(provenance, "OWNER TO CHOOSE"); // so a copied template declares nothing by accident
  const slots = (kind: string, language: string) =>
    entries.filter((e: Card & { kind: string; language: string }) => e.kind === kind && e.language === language)
      .map((e: { card_id: string }) => e.card_id);
  const taEn = ["overfitting", "data_leakage", "precision", "recursion", "queue", "linked_list"];
  assert.equal(entries.length, 22);
  assert.deepEqual(slots("clear", "ta-en"), taEn);
  assert.deepEqual(slots("clear", "en"), ["underfitting", "recall", "accuracy", "loop", "dynamic_programming", "stack"]);
  assert.deepEqual(slots("pair", "en"), taEn);
  const vague = entries.filter((e: { kind: string }) => e.kind === "vague");
  assert.deepEqual(vague.map((e: { card_id: null }) => e.card_id), [null, null, null, null]);
  assert.deepEqual(vague.map((e: { group: string }) => e.group), [...new Set(deck.map((c) => c.group))]);
  for (const entry of entries) assert.deepEqual(entry.lines, ["OWNER TO WRITE"]);
});
