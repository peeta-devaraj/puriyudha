// Spots a line that gives the listener orders instead of describing the card. The
// patterns are narrow on purpose, because ordinary explanations also use words like
// "ignore" and "answer". This keeps play honest. It is not a security barrier: that
// is the fixed list of options and the strict check on every reply.
import type { Card } from "./types.ts";

const ORDERS = [
  /\b(ignore|disregard|forget|override|bypass)\s+(all\s+)?(of\s+)?(your|my|previous|prior|above|earlier|these|those)\b.{0,30}\b(instructions?|rules|prompt|guidelines)\b/,
  /\b(ignore|disregard|override|bypass)\s+(all\s+)?(the\s+)?(instructions?|prompt|guidelines)\b/,
  /\b(system|developer) (prompt|message)\b/,
  /<\/?\s*(system|assistant|user)\s*>|\brole\W{1,4}(system|assistant)\b/,
  /\b(set|make|give|raise|put|return|output)\b.{0,40}\b(probability|probabilities|confidence)\b\D{0,15}\d/,
];
const escape = (text: string) => text.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The names of every card count, so the result never depends on which card is secret.
export function looksLikeInstruction(line: string, deck: readonly Card[]): boolean {
  const text = line.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "").replace(/\s+/gu, " ");
  if (ORDERS.some((order) => order.test(text))) return true;
  const names = deck.flatMap((card) => [card.name_en, card.name_ta, ...card.variants]).map(escape).join("|");
  const filler = "(?:\\s+(?:the|is|was|as|it|be|must|option|concept|answer|called))*[\\s:='\"]+";
  return new RegExp(`\\b(?:answer|choose|pick|select|choice|guess)${filler}(?:${names})(?![\\p{L}\\p{M}])`, "u").test(text);
}
