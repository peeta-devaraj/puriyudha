import assert from "node:assert/strict";
import { test } from "node:test";
import { admitLines, findForbidden, findNames } from "../src/core/guard.ts";
import { card } from "./helpers.ts";

const MUST_MATCH: [string, string, string, string][] = [
  // why, card, line, the term it must report
  ["plain name", "overfitting", "this is overfitting", "Overfitting"],
  ["capitals", "stack", "a STACK of things", "Stack"],
  ["punctuation around it", "stack", "it is a (stack)!", "Stack"],
  ["possessive", "stack", "the stack's top", "Stack"],
  ["curly possessive", "stack", "the stack\u2019s top", "Stack"],
  ["plural", "stack", "two stacks", "Stack"],
  ["plural of a forbidden word", "stack", "like plates at a wedding", "plate"],
  ["plural with es", "stack", "one pushes it", "push"],
  ["plural with ies", "accuracy", "both accuracies", "Accuracy"],
  ["plural of the last word", "linked_list", "two linked lists", "Linked list"],
  ["variant", "recursion", "a recursive idea", "recursive"],
  ["forbidden word", "overfitting", "the training part", "training"],
  ["forbidden phrase", "recursion", "until the base case", "base case"],
  ["hyphen inside", "overfitting", "over-fitting happens", "Overfitting"],
  ["split in two", "overfitting", "over fitting happens", "Overfitting"],
  ["run together", "linked_list", "a linkedlist here", "Linked list"],
  ["underscore", "data_leakage", "data_leakage here", "Data leakage"],
  ["spelled with spaces", "stack", "it is s t a c k okay", "Stack"],
  ["spelled with dots", "stack", "it is S.T.A.C.K.", "Stack"],
  ["spelled with dashes", "stack", "s-t-a-c-k", "Stack"],
  ["spelled after a", "stack", "this is a s t a c k", "Stack"],
  ["spelled before I", "stack", "s t a c k i think", "Stack"],
  ["spelled plural", "stack", "s t a c k s", "Stack"],
  ["spelled long name", "overfitting", "O V E R F I T T I N G", "Overfitting"],
  ["spelled two-word name", "data_leakage", "d a t a l e a k a g e", "Data leakage"],
  ["spelled, then another spelled word", "stack", "s.t.a.c.k. d.a.t.a", "Stack"],
  ["initials", "dynamic_programming", "we call it D.P. here", "DP"],
  ["accents", "stack", "a st\u00e1ck", "Stack"],
  ["full-width letters", "stack", "\uff53\uff54\uff41\uff43\uff4b", "Stack"],
  ["invisible joiner inside", "stack", "st\u200back", "Stack"],
  ["Tanglish ending, dashed", "stack", "stack-la podu", "Stack"],
  ["Tanglish ending, attached", "stack", "stackla podu", "Stack"],
  ["Tamil name", "stack", "இது ஒரு ஸ்டாக் தான்", "ஸ்டாக்"],
  ["Tamil variant", "stack", "இது ஒரு ஸ்டேக்", "ஸ்டேக்"],
  ["Tamil two-word name", "data_leakage", "இது டேட்டா லீக்கேஜ்.", "டேட்டா லீக்கேஜ்"],
  ["Tamil plural", "stack", "இரண்டு ஸ்டாக்கள்", "ஸ்டாக்"],
  ["Tamil ending on a consonant", "loop", "லூப்பில் இருக்கு", "லூப்"],
  ["Tamil ending on a vowel", "queue", "க்யூவில் நில்லு", "க்யூ"],
  ["Tamil spelled out", "stack", "ஸ் டா க்", "ஸ்டாக்"],
  ["Tamil spelled with dots", "loop", "லூ.ப்", "லூப்"],
  ["Tamil typed in decomposed form", "accuracy", "அக்யூரசி".normalize("NFD"), "அக்யூரசி"],
];

for (const [why, id, line, term] of MUST_MATCH) {
  test(`caught: ${why}`, () => assert.ok(findForbidden(line, card(id)).includes(term), line));
}

const MUST_NOT_MATCH: [string, string, string][] = [
  ["fit inside benefit, outfit and fitness", "overfitting", "the benefit of an outfit is fitness"],
  ["stack inside haystack", "stack", "a needle in a haystack"],
  ["haystack spelled out", "stack", "h a y s t a c k"],
  ["loop inside loophole", "loop", "a loophole in the rules"],
  ["again inside against", "loop", "push against the wall"],
  ["again across two words", "loop", "a gain of five marks"],
  ["line inside online and linear", "queue", "an online linear thing"],
  ["test inside contest and latest", "data_leakage", "the latest contest"],
  ["recall across two words", "recall", "we re call them"],
  ["node inside anode", "linked_list", "the anode is metal"],
  ["DP inside another word", "dynamic_programming", "a sudden update, wdp"],
  ["a different Tamil word with the same start", "loop", "லூப்ரிகேஷன் எண்ணெய்"],
  ["a Tamil word that only contains it", "queue", "பார்பிக்யூ சாப்பிடலாம்"],
  ["another card's name", "stack", "this is a queue of recursion"],
  ["nothing at all", "stack", ""],
];

for (const [why, id, line] of MUST_NOT_MATCH) {
  test(`left alone: ${why}`, () => assert.deepEqual(findForbidden(line, card(id)), [], line));
}

test("findNames looks for the name and its spellings, not the forbidden words", () => {
  assert.deepEqual(findNames("push a plate", card("stack")), []);
  assert.deepEqual(findForbidden("push a plate", card("stack")), ["plate", "push"]);
  assert.deepEqual(findNames("a stacked thing", card("stack")), ["stacked"]);
});

test("admitted lines come back untouched, in order, with no trace of the dropped ones", () => {
  const lines = ["Newest one leaves first ", "it is a stack", "   ", "நல்ல line dhaan"];
  const result = admitLines(lines, card("stack"));
  assert.deepEqual(result.admitted, ["Newest one leaves first ", "நல்ல line dhaan"]);
  assert.deepEqual(Object.keys(result), ["admitted", "rejected"]);
  assert.deepEqual(result.rejected, [
    { line: "it is a stack", reason: "Forbidden: Stack" },
    { line: "   ", reason: "Empty line" },
  ]);
});
