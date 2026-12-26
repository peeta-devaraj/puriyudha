// Every text of the game that has to be translated, read from the places that show it. So a
// new text can't be forgotten: it is on this list as soon as the page uses it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Card } from "../core/types.ts";
import { COMPARISONS } from "../learn/comparisons.ts";
import { BEATS, DECOY } from "../learn/tutorial.ts";
import { toCandidates } from "../sarvam/prism.ts";
import { PROVENANCE_NOTES } from "../settings.ts";
import { loadReplay } from "../web/replay.ts";

// The story is what she says and what the recorded round tells. Sentences, so Sarvam's
// translation model gets them. The rest is buttons, labels and notices, often a word or two
// that means nothing alone. Those go to Sarvam 105B, which can be told what they are for.
export type Text = { english: string; isStory: boolean; isHers: boolean };

export const HER_LINES = "src/core/doll.ts";
const unescape = (html: string) => html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

export function textsIn(path: string, source: string): string[] {
  if (!path.endsWith(".html")) return [...source.matchAll(/\bt\(("(?:[^"\\]|\\.)*")/g)].map(([, words]) => JSON.parse(words));
  return [
    ...[...source.matchAll(/<\w+[^>]*\sdata-t\b[^>]*>([^<]*)</g)].map(([, words]) => unescape(words)),
    ...[...source.matchAll(/<\w+[^>]*\sdata-label\b[^>]*>/g)].map(([tag]) => unescape(/aria-label="([^"]*)"/.exec(tag)![1])),
  ];
}

export function everyText(root: string, deck: readonly Card[], files: readonly string[]): Text[] {
  const read = (path: string) => readFileSync(join(root, ...path.split("/")), "utf8");
  const replay = loadReplay(root, toCandidates(deck));
  const hers = textsIn(HER_LINES, read(HER_LINES));
  const story = [...BEATS.map(({ caption }) => caption), DECOY.line, DECOY.why, ...replay.steps.map(({ line }) => line)];
  const rest = [
    ...["public/index.html", ...files.filter((path) => path !== HER_LINES)].flatMap((path) => textsIn(path, read(path))),
    ...BEATS.flatMap(({ next }) => (next === null ? [] : [next])),
    PROVENANCE_NOTES[replay.provenance],
    ...deck.flatMap((card) => card.key_points),
    ...COMPARISONS.flatMap(({ title, scene, question, options, rules }) => [title, scene, question, ...options.flatMap(({ text, why }) => [text, why]), ...rules]),
  ];
  return [...new Set([...hers, ...story, ...rest])].map((english) => ({ english, isHers: hers.includes(english), isStory: hers.includes(english) || story.includes(english) }));
}

// What a text is for, where its words alone don't say it.
export const NOTES: Readonly<Record<string, string>> = {
  "Do you get it?": "what the game's name, a Tamil word, means",
  "Language": "the menu to choose a language",
  "Take a card": "button: the player gets an idea to explain",
  "Another card": "button: a different idea to explain",
  "Take a new card": "button: a different idea to explain",
  "The round": "one game, from the first line to the look back",
  "The listener": "the doll",
  "Tell her": "button: gives the player's sentence to the doll",
  "Take it back": "button: removes the sentence just written",
  "Start over": "button",
  "Back": "button: to the previous question",
  "Option": "heading of a table: the ideas she can choose from",
  "Probability": "heading of a table",
  "Listening": "her state: she waits for a sentence",
  "Thinking": "her state",
  "No answer": "her state: no guess came from her",
  "Uncertain": "her state: she doesn't know which idea it is",
  "Likely concept": "her state: she believes she knows the idea",
  "Wrong guess": "her state: she named another idea",
  "Revised guess": "her state: she changed her guess",
  "Finished": "the round is over",
  "not enough yet": "in the list of ideas: she hasn't heard enough to choose one",
  "explained": "the player's mark for a point: I explained it",
  "missed": "the player's mark for a point: I left it out",
  "not sure": "the player's mark for a point",
  "not marked": "the player has not marked this point",
  "Line {number}": "a sentence the player said, first, second or third",
  "1 line left": "the player may say one more sentence",
  "{left} lines left": "how many more sentences the player may say",
  "Your lines": "the sentences the player said",
  "Their lines": "the sentences another player said",
  "Their card": "the idea another player explained",
  "Your card": "the idea the player explains",
  "Point {number} of {all}": "a key point of the idea",
  "Next point": "button: to the next key point of the idea",
  "Straight": "button: a straight line in a chart",
  "Gentle": "button: a slightly curved line in a chart",
  "Wobbly": "button: a wavy line in a chart",
  "Answers kept": "button: the way of computing that saves its answers",
  "Plain recursion": "button: the way of computing that saves nothing",
  "And the next": "button: takes the next bangle and serves the next person",
  "Yes.": "the player's answer was right",
  "Not quite.": "the player's answer was wrong",
  "{one} and {other}": "a list of two",
};

// ---- A translation is used only when it can be right ----

const holes = (text: string) => (text.match(/\{[^}]*\}?|\}/g) ?? []).sort().join(" ");
export function problemWith(english: string, translated: string, script: string): string | null {
  if (translated.trim() === "") return "it is empty";
  if (/[\p{Cc}<>]/u.test(translated)) return "it has line breaks or tags";
  if (holes(translated) !== holes(english)) return "the {parts} to fill in are not the same";
  if (!new RegExp(`\\p{Script=${script}}`, "u").test(translated)) return "it has no letters of the language";
  if (/(\p{L})\1{5}/u.test(translated)) return "it stutters";
  if ([...translated].length > 3 * [...english].length + 40) return "it is far too long";
  return null;
}
