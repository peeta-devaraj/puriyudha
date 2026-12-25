// Checks a deck file before anything uses it.
import {
  DECK_SIZE,
  DESCRIPTION_MAX_CHARACTERS,
  DESCRIPTION_MIN_CHARACTERS,
  GROUP_SIZE,
  NOT_ENOUGH_ID,
} from "../config.ts";
import { findNames } from "./guard.ts";
import type { Card } from "./types.ts";

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isTextList = (value: unknown, size?: number): value is string[] =>
  Array.isArray(value) && value.every(isText) && (size === undefined || value.length === size);

function cardProblems(card: Card): string[] {
  const problems: string[] = [];
  if (!isText(card.id) || !/^[a-z][a-z_]*$/.test(card.id) || card.id === NOT_ENOUGH_ID) problems.push("bad id");
  for (const field of ["name_en", "name_ta", "group", "listener_description", "source_url"] as const) {
    if (!isText(card[field])) problems.push(`${field} is missing`);
  }
  if (!isTextList(card.variants)) problems.push("variants must be a list of text");
  if (!isTextList(card.forbidden, 3)) problems.push("forbidden must hold 3 words");
  if (!isTextList(card.key_points, 3)) problems.push("key_points must hold 3 points");
  if (typeof card.description_approved !== "boolean") problems.push("description_approved must be true or false");
  if (typeof card.key_points_approved !== "boolean") problems.push("key_points_approved must be true or false");
  return problems;
}

export function deckProblems(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ["The deck is not a list"];
  if (raw.some((card) => card === null || typeof card !== "object")) return ["A card is not an object"];
  const deck = raw as Card[];
  const problems = deck.flatMap((card, i) => cardProblems(card).map((p) => `Card ${i + 1}: ${p}`));
  if (deck.length !== DECK_SIZE) problems.push(`The deck has ${deck.length} cards, not ${DECK_SIZE}`);
  if (new Set(deck.map((c) => c.id)).size !== deck.length) problems.push("Two cards share an id");
  if (problems.length > 0) return problems;

  for (const group of new Set(deck.map((c) => c.group))) {
    const size = deck.filter((c) => c.group === group).length;
    if (size !== GROUP_SIZE) problems.push(`Group ${group} has ${size} cards, not ${GROUP_SIZE}`);
  }
  for (const card of deck) {
    const length = [...card.listener_description].length;
    if (length < DESCRIPTION_MIN_CHARACTERS || length > DESCRIPTION_MAX_CHARACTERS) {
      problems.push(`${card.id}: the description has ${length} characters`);
    }
    if (deck.some((other) => findNames(card.listener_description, other).length > 0)) {
      problems.push(`${card.id}: the description contains a concept name from the deck`);
    }
  }
  return problems;
}

export function parseDeck(raw: unknown): Card[] {
  const problems = deckProblems(raw);
  if (problems.length > 0) throw new Error(`The deck file is not usable. ${problems.join(". ")}`);
  return raw as Card[];
}
