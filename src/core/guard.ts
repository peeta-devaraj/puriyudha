// The forbidden-word check. This is the only module that may be told which card
// is secret. What it hands on is plain admitted lines, with no trace of the rest.
import type { Card } from "./types.ts";

type Token = { text: string; gapBefore: string };

const LONG_TERM = 8; // long enough that a split spelling ("over fitting") cannot be a coincidence
const FILLER = new Set(["a", "i"]); // real one-letter words that may sit next to a spelled-out one
const SINGLE_LETTER = /^\p{L}\p{M}*$/u;
const TAMIL = /\p{Script=Tamil}/u;

// Tamil endings typed in English letters straight after an English word: "stackla".
const LATIN_TAMIL_ENDINGS = ["la", "ku", "nu", "oda", "um"];
// Tamil endings that start with a vowel sign, and ones that start with a consonant.
const VOWEL_ENDINGS = ["ை", "ில்", "ின்", "ால்", "ுக்கு", "ுல", "ும்", "ோட", "ு", "ுகள்"];
const CONSONANT_ENDINGS = ["கள்", "க்கள்", "ல", "ல்", "க்கு", "ன்", "னு"];
const VIRAMA = "்";

// The other nine languages have too many endings to list. There a word counts as the name
// when it starts with it, as in "ಸ್ಟ್ಯಾಕ್ನಲ್ಲಿ", in the stack. A nasal sign right after the name
// makes another word: "क्यू" is queue, but "क्यूंकि" is because.
const OTHER_INDIAN = /[\u0900-\u0b7f\u0c00-\u0d7f]/;
const LAST_VIRAMA = /[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0c4d\u0ccd\u0d4d]$/;
const NUKTA = /[\u093c\u09bc\u0a3c\u0abc\u0b3c]/g;
const NASAL_FIRST = /^[\u0901\u0902\u0981\u0982\u0a01\u0a02\u0a70\u0a81\u0a82\u0b01\u0b02\u0c01\u0c02\u0c82\u0d02]/;
function startsWithName(word: string, name: string): boolean {
  const [said, stem] = [word.replace(NUKTA, ""), name.replace(NUKTA, "").replace(LAST_VIRAMA, "")];
  return said.startsWith(stem) && !NASAL_FIRST.test(said.slice(stem.length));
}

function normalise(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // accents on English letters
    .normalize("NFC")
    .toLowerCase()
    .replace(/\p{Cf}/gu, "") // invisible joiners and soft hyphens
    .replace(/(?<=\p{L})['\u2019\u02bc](?=\p{L})/gu, ""); // apostrophes inside a word
}

function tokenise(text: string): Token[] {
  const tokens: Token[] = [];
  let end = 0;
  const normal = normalise(text);
  for (const match of normal.matchAll(/[\p{L}\p{M}]+|\p{N}+/gu)) {
    tokens.push({ text: match[0], gapBefore: normal.slice(end, match.index) });
    end = match.index + match[0].length;
  }
  return tokens;
}

function tamilForms(word: string): string[] {
  const forms = CONSONANT_ENDINGS.map((ending) => word + ending);
  if (word.endsWith(VIRAMA)) {
    const stem = word.slice(0, -1); // the vowel sign replaces the dot
    const doubled = word + stem.at(-1); // or the last consonant doubles first
    for (const ending of VOWEL_ENDINGS) forms.push(stem + ending, doubled + ending);
  } else {
    for (const ending of VOWEL_ENDINGS) forms.push(`${word}வ${ending}`, `${word}ய${ending}`);
  }
  return forms;
}

// Every spelling of one word that counts as the same word: singular, plural and
// the everyday Tamil endings.
function wordForms(word: string): string[] {
  if (TAMIL.test(word)) return [word, ...tamilForms(word)];
  const singulars = [word];
  if (/[^s]s$/.test(word)) singulars.push(word.slice(0, -1));
  if (/(s|x|z|ch|sh)es$/.test(word)) singulars.push(word.slice(0, -2));
  if (word.endsWith("ies")) singulars.push(`${word.slice(0, -3)}y`);
  const forms: string[] = [];
  for (const single of singulars) {
    forms.push(single, `${single}s`);
    if (/(s|x|z|ch|sh)$/.test(single)) forms.push(`${single}es`);
    if (/[^aeiou]y$/.test(single)) forms.push(`${single.slice(0, -1)}ies`);
    for (const ending of LATIN_TAMIL_ENDINGS) forms.push(single + ending);
  }
  return forms;
}

// Runs of one-letter words, such as "s t a c k" or "S.T.A.C.K.". A run is also
// tried in pieces wherever the separator changes, so two spelled words still split.
function spelledRuns(tokens: readonly Token[]): string[][] {
  const runs: string[][] = [];
  let whole: string[] = [];
  let piece: string[] = [];
  let separator: string | null = null;
  const closePiece = () => {
    if (piece.length > 1) runs.push(piece);
    piece = [];
    separator = null;
  };
  const closeWhole = () => {
    closePiece();
    if (whole.length > 1) runs.push(whole);
    whole = [];
  };
  for (const token of tokens) {
    if (!SINGLE_LETTER.test(token.text)) {
      closeWhole();
      continue;
    }
    if (piece.length > 0) {
      if (separator !== null && token.gapBefore !== separator) closePiece();
      else separator = token.gapBefore;
    }
    whole.push(token.text);
    piece.push(token.text);
  }
  closeWhole();
  return runs;
}

function spellsOut(run: readonly string[], forms: ReadonlySet<string>): boolean {
  for (let start = 0; start < run.length; start++) {
    for (let end = run.length; end > start + 1; end--) {
      if (forms.has(run.slice(start, end).join(""))) return true;
      if (!FILLER.has(run[end - 1])) break;
    }
    if (!FILLER.has(run[start])) break;
  }
  return false;
}

function contains(tokens: readonly Token[], runs: readonly string[][], term: string): boolean {
  const words = tokenise(term).map((t) => t.text);
  if (words.length === 0) return false;
  const opening = words.slice(0, -1);
  const forms = new Set(wordForms(words[words.length - 1]).map((last) => opening.join("") + last));
  const longest = Math.max(...[...forms].map((form) => form.length));
  const isLong = words.join("").length >= LONG_TERM;
  const isOther = OTHER_INDIAN.test(term);

  for (let start = 0; start < tokens.length; start++) {
    let joined = "";
    for (let end = start; end < tokens.length && joined.length < longest; end++) {
      joined += tokens[end].text;
      if (!forms.has(joined) && !(isOther && startsWithName(joined, words.join("")))) continue;
      const count = end - start + 1;
      const sameWords = count === words.length && opening.every((word, i) => tokens[start + i].text === word);
      if (count === 1 || sameWords || isLong) return true;
    }
  }
  return runs.some((run) => spellsOut(run, forms));
}

function findTerms(line: string, terms: readonly string[]): string[] {
  const tokens = tokenise(line);
  const runs = spelledRuns(tokens);
  return [...new Set(terms)].filter((term) => contains(tokens, runs, term));
}

// The card's own name or a spelling of it.
export function findNames(line: string, card: Card): string[] {
  return findTerms(line, [card.name_en, card.name_ta, ...card.variants]);
}

// The name, its spellings and the forbidden words. Returns the terms that were said.
export function findForbidden(line: string, card: Card): string[] {
  return findTerms(line, [card.name_en, card.name_ta, ...card.variants, ...card.forbidden]);
}

export type AdmitResult = {
  admitted: string[];
  rejected: { line: string; reason: string }[];
};

export function admitLines(lines: readonly string[], card: Card): AdmitResult {
  const result: AdmitResult = { admitted: [], rejected: [] };
  for (const line of lines) {
    const said = findForbidden(line, card);
    if (line.trim() === "") result.rejected.push({ line, reason: "Empty line" });
    else if (said.length > 0) result.rejected.push({ line, reason: `Forbidden: ${said.join(", ")}` });
    else result.admitted.push(line);
  }
  return result;
}
