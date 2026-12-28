// Every text of the game that has to be translated, read from the places that show it. So a
// new text can't be forgotten: it is on this list as soon as the page uses it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Card } from "../core/types.ts";
import { COMPARISONS } from "../learn/comparisons.ts";
import { BEATS, OTHER_LINE } from "../learn/tutorial.ts";
import { toCandidates } from "../sarvam/prism.ts";
import { PROVENANCE_NOTES } from "../settings.ts";
import { loadReplay } from "../web/replay.ts";

// A sentence of the recorded explanation means the same anywhere, so Sarvam's translation
// model gets it. Everything else goes to Sarvam 105B, which can be told what a text is for.
// Without that, "recursion" became "recycling", and she was rude to the player.
export type Text = { english: string; isSaid: boolean; isHers: boolean; about?: string };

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
  const said = [replay.other.line, ...replay.steps.map(({ line }) => line)];
  const captions = [...BEATS.map(({ caption }) => caption), OTHER_LINE];
  const rest = [
    ...["public/index.html", ...files.filter((path) => path !== HER_LINES)].flatMap((path) => textsIn(path, read(path))),
    ...captions,
    ...BEATS.flatMap(({ next }) => (next === null ? [] : [next])),
    PROVENANCE_NOTES[replay.provenance],
    ...deck.flatMap((card) => card.key_points),
    ...COMPARISONS.flatMap(({ title, scene, question, options, rules }) => [title, scene, question, ...options.flatMap(({ text, why }) => [text, why]), ...rules]),
  ];
  const about = new Map<string, string>([
    ...COMPARISONS.flatMap(({ title, scene, question, options, rules }) =>
      [title, scene, question, ...options.flatMap(({ text, why }) => [text, why]), ...rules].map((text): [string, string] => [text, `belongs to this example: ${scene} ${question}`])),
    ...deck.flatMap(({ name_en, key_points }) => key_points.map((point): [string, string] => [point, `a fact about ${name_en}`])),
    ...captions.map((text): [string, string] => [text, "told to someone who watches a recorded round, in which a player explains dynamic programming and she first believes it is recursion"]),
  ]);
  return [...new Set([...hers, ...said, ...rest])].map((english) => ({ english, isHers: hers.includes(english), isSaid: said.includes(english), about: about.get(english) }));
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
  "Listening": "her state, said about her: she is listening",
  "Thinking": "her state, said about her: she is thinking",
  "No answer": "her state: no guess came from her",
  "Uncertain": "her state, said about her: she isn't sure",
  "Likely concept": "her state: she believes she knows the idea",
  "Wrong guess": "her state: she named another idea",
  "Revised guess": "her state: she changed her guess",
  "Finished": "the round is over",
  "not enough yet": "in the list of ideas: she hasn't heard enough to choose one",
  "explained": "the player's mark for a point: I explained it",
  "missed": "the player's mark for a point: I left it out",
  "I missed it": "button: I left this point out of my explanation. Not: I didn't understand it",
  "They missed it": "button: the other player left this point out. Not: they didn't understand it",
  "Marked by you: missed.": "the point was left out of the explanation. Not: it wasn't understood",
  "You marked: missed.": "the point was left out of the explanation. Not: it wasn't understood",
  "Last time: missed.": "the point was left out of the explanation. Not: it wasn't understood",
  "Newly marked as explained.": "this time the player marked the point as explained, last time not",
  "By your own marks.": "the player set these marks, nobody else did",
  "not sure": "the player's mark for a point",
  "not marked": "the player has not marked this point",
  "Line {number}": "a sentence the player said, first, second or third",
  "1 line left": "the player may say one more sentence",
  "{left} lines left": "how many more sentences the player may say",
  "Your lines": "the sentences the player said",
  "Their lines": "the sentences another player said",
  "Their card": "the idea another player explained",
  "Your card": "the idea the player explains",
  "Point {number} of {all}": "a key point of the idea. Write it with a slash, as in: Point {number} / {all}",
  "I'm 18 or over and I agree": "a box to tick. It has to fit a man and a woman, so say something like: my age is 18 or more, and I agree",
  "The listener": "heading: the doll, a woman who listens",
  "Tell me again. I'm not looking.": "she says this to the player. She doesn't look at the card, so that she can't cheat",
  "Read your card. I'm not looking.": "she says this to the player. She doesn't look at the card, so that she can't cheat",
  "That's the skill: find what is true of your idea and not of the one she has in mind.": "what this game trains: finding a fact that is true of your own idea, but false of the other idea, the one she is thinking of",
  "Her guess moved most here, toward the right card.": "beside one of the player's sentences: this sentence changed her guess more than the others did",
  "Her guess moved most here, away from the right card.": "beside one of the player's sentences: this sentence changed her guess more than the others did",
  "This tells her what to answer instead of describing your card, so she didn't hear it.": "shown when the player's sentence was an order to her, and not a description of the card",
  "Check what was heard before she gets it.": "the player spoke and the computer wrote it down. The player reads it before it is sent to her",
  "She also looked at {ideas}.": "she also thought that it could be one of these ideas",
  "She changed from {before} to {now}.": "first she guessed one idea, now another",
  "Gone so far: bangles {bangles}, and people {people}.": "the bangles already taken off, and the people already served",
  "Take one from each": "button: takes one bangle off, and one person out of the queue",
  "Next point": "button: to the next key point of the idea",
  "Straight": "button: a straight line in a chart",
  "Gentle": "button: a slightly curved line in a chart. Say: slightly curved",
  "Wobbly": "button: a wavy line in a chart, which goes up and down. Say: wavy",
  "Answers kept": "button: the way of computing that saves its answers",
  "Plain recursion": "button: the way of computing that saves nothing",
  "And the next": "button: takes the next bangle and serves the next person",
  "Yes.": "the player's answer was right",
  "Not quite.": "the player's answer was wrong, said kindly: not fully right. Never: not at all",
  "{one} and {other}": "a list of two",
  "Don't say": "label before the words that the player may not use",
  "Explain it without saying": "heading above the words that the player may not use",
  "What she could tell": "heading: what she understood from the player's words. Not: what she could say",
  "This is only which of twelve ideas your words pointed to. It doesn't show that you understand it, that what you said is true, or how good your English is.": "under her guess: what the guess says, and what it doesn't say",
  "After a round you mark your own explanation. A closed loop is a point you marked as explained. The marks last until you close the page.": "each mark is drawn as a line around a dot, and the line closes to a loop when the point was explained",
  "She took it for {other} on the way": "during the round she wrongly believed that it was this other idea",
  "Easy to mix up with {other}": "two ideas that people often confuse",
  "On the way she guessed {ideas}.": "during the round, before her last guess",
  "She names an idea only from 80%.": "she says the name of an idea only when she is at least 80% sure",
  "Look back at it": "button: shows a review of the round",
  "Finish and look back": "button: ends the round and shows a review of it",
  "Get this across this time": "heading above the points that the player left out last time",
  "Skip the check": "button: the player doesn't want to mark the points",
  "in English, {language} or both": "after 'Describe your card': the languages the player may write in",
  "The newest leaves first. In and out at the same end.": "the same as: The newest thing goes out first. Here 'leaves' is the verb, to go away",
  "The oldest leaves first. In at one end, out at the other.": "the same as: The oldest thing goes out first. Here 'leaves' is the verb, to go away",
  "Off by {old} on average for the old days.": "the average error of a line in a chart. Say: for the old days, an error of {old} on average",
  "Off by {old} on average for the old days, and by {fresh} for the new ones (hollow dots).": "the average error of a line in a chart. Say: for the old days, an error of {old} on average, and for the new days, of {fresh}. The new days are drawn as hollow dots",
  "{worked_out} climbs worked out. {known} were already known, so they were only looked up, and nothing below them was needed.": "a climb is a way up some steps. For so many climbs the computer had to work out the answer",
  "Each circle is a climb of that many steps. {worked_out} climbs worked out, some of them more than once.": "under a drawing of circles with numbers: the circle with a 3 stands for climbing 3 steps. {worked_out} says for how many climbs the computer had to work out the answer",
  "Gives the share of those that really are positive": "share: how many percent of these items",
  "Gives the share of those that the model found": "share: how many percent of these items",
  [PROVENANCE_NOTES["ai-assisted-development"]]: "a notice: AI helped to write the sentences of this round, so the round proves nothing about people",
};

// ---- A translation is used only when it can be right ----

// The model that is told to keep these in English letters has to. "Loop", "stack" and "queue"
// are also everyday words here, so they aren't on this list.
export const KEPT = ["dynamic programming", "recursion", "precision", "recall", "sarvam", "prism", "claude", "cloudflare"];
export const losesName = (english: string, translated: string): boolean =>
  KEPT.some((name) => new RegExp(`\\b${name}\\b`, "i").test(english) && !translated.toLowerCase().includes(name));

// Words that one model or the other got wrong, in the game's own sense.
const BANGLE: Readonly<Record<string, string>> = { hi: "चूड़ी", bn: "চুড়ি", ta: "வளையல்", te: "గాజు", mr: "बांगडी", gu: "બંગડી", kn: "ಬಳೆ", ml: "വള", pa: "ਚੂੜੀ", or: "ଚୁଡ଼ି" };
const SENSES: readonly (readonly [RegExp, string | ((language: string) => string)])[] = [
  [/\bbangles?\b/i, (language) => `a bangle is the ring worn on the arm: ${BANGLE[language]}`],
  [/\b(your|own) marks\b/i, "marks are the ticks that the player set, not grades"],
  [/\bbobblehead\b/i, "a bobblehead doll is the traditional doll of Thanjavur. Say what it is, a doll that nods its head, and not the English word"],
  [/\bgolu\b/i, "golu is the festival display of dolls on steps"],
  [/\bkolam\b/i, "a kolam is the pattern drawn on the ground at the door"],
  [/\baccidents?\b/i, "accidents here means things that were so by chance"],
  [/\boverlap\b/i, "overlap here means that some of the smaller problems are the same"],
  [/\bserved\b/i, "served here means getting the ticket"],
  [/\bwobbly one\b/i, "the wavy line in the chart, which goes up and down"],
  [/\bNot quite\b/, "not quite means: not fully. Never: not at all"],
];
export function noteOn({ english, isHers, about }: Text, language: string): string | undefined {
  const own = Object.hasOwn(NOTES, english) ? NOTES[english] : undefined;
  const hers = isHers ? "she says this herself, to the player, so what she says about herself is in the feminine form" : undefined;
  const notes = [hers, own, about, ...SENSES.filter(([word]) => word.test(english)).map(([, sense]) => (typeof sense === "string" ? sense : sense(language)))].filter((note) => note !== undefined);
  return notes.length > 0 ? [...new Set(notes)].join(". ") : undefined;
}

const holes = (text: string) => (text.match(/\{[^}]*\}?|\}/g) ?? []).sort().join(" ");
const numbers = (text: string): string[] => text.match(/\d+/g) ?? [];
// What may be in English letters: the names of the ideas and of the companies.
const NAMES = /\{[^}]*\}|\b(overfitting|underfitting|data leakage|precision|recall|accuracy|recursion|loops?|dynamic programming|stack|queue|linked list|sarvam|prism|claude|cloudflare|puriyudha|ai)\b/gi;
// Everyday English words, only spelled in the letters of the language: it, your, this, these, missed, marked, listening, sure.
// A model sometimes does that to a whole text. "Card" or "round" may be spelled so, these never.
const ONLY_SPELLED: Readonly<Record<string, string>> = {
  Devanagari: "इट योर दिस दीज़ मिस्ड मार्क्ड लिसनिंग श्योर",
  Bengali: "ইট ইয়োর দিস দিজ মিসড মার্কড লিসনিং শিওর",
  Tamil: "இட் யுவர் திஸ் தீஸ் மிஸ்டு மார்க்டு லிசனிங் ஷ்யூர்",
  Telugu: "ఇట్ యువర్ దిస్ దీస్ మిస్డ్ మార్క్డ్ లిజనింగ్ ష్యూర్",
  Gujarati: "ઇટ યોર ધિસ ધીસ મિસ્ડ માર્ક્ડ લિસનિંગ શ્યોર",
  Kannada: "ಇಟ್ ಯುವರ್ ದಿಸ್ ದೀಸ್ ಮಿಸ್ಡ್ ಮಾರ್ಕ್ಡ್ ಲಿಸನಿಂಗ್ ಶ್ಯೂರ್",
  Malayalam: "ഇറ്റ് യുവർ ദിസ് ദീസ് മിസ്ഡ് മാർക്ക്ഡ് ലിസണിംഗ് ഷുവർ",
  Gurmukhi: "ਇਟ ਯੂਅਰ ਦਿਸ ਦੀਜ਼ ਮਿਸਡ ਮਾਰਕਡ ਲਿਸਨਿੰਗ ਸ਼ਿਓਰ",
  Oriya: "ଇଟ୍ ୟୋର୍ ଦିସ୍ ଦିଜ୍ ମିସଡ୍ ମାର୍କଡ୍ ଲିସନିଂ ସିଓର୍",
};
function isOnlySpelled(translated: string, script: string): boolean {
  const spelled = (ONLY_SPELLED[script] ?? "").split(" ");
  return translated.split(/[^\p{L}\p{M}\u200c\u200d]+/u).some((word) => word !== "" && spelled.includes(word));
}
export function problemWith(english: string, translated: string, script: string): string | null {
  if (translated.trim() === "") return "it is empty";
  if (/[\p{Cc}<>]/u.test(translated)) return "it has line breaks or tags";
  if (holes(translated) !== holes(english)) return "the {parts} to fill in are not the same";
  if (!new RegExp(`\\p{Script=${script}}`, "u").test(translated)) return "it has no letters of the language";
  const [latin] = /[a-z]{2,}/i.exec(translated.replace(NAMES, "")) ?? [];
  if (latin !== undefined) return `the word "${latin}" is in English letters`;
  if (isOnlySpelled(translated, script)) return "it is English in the letters of the language, not a translation";
  if (numbers(english).some((number) => !numbers(translated).includes(number))) return "a number is missing. Numbers stay in the digits 0 to 9";
  if (/(\p{L})\1{5}/u.test(translated)) return "it stutters";
  if ([...translated].length > 3 * [...english].length + 40) return "it is far too long";
  if (5 * [...translated].length < [...english].length) return "it is far too short";
  return null;
}
