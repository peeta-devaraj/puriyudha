// Belief maths. Pure functions over the raw probabilities Prism returned.
import { NOT_ENOUGH_ID, TORN_FLOOR } from "../settings.ts";
import type { Probabilities } from "./types.ts";

// How spread out her beliefs are: 0 when certain, 1 when evenly spread.
export function normalisedEntropy(p: Probabilities): number {
  const values = Object.values(p);
  const sum = values.reduce((a, b) => a + b, 0);
  if (values.length < 2 || sum <= 0) return 0;
  let entropy = 0;
  for (const value of values) {
    const share = value / sum; // rounded answers may add up to 0.99 or 1.01
    if (share > 0) entropy -= share * Math.log(share);
  }
  return Math.min(1, Math.max(0, entropy / Math.log(values.length)));
}

export type TopOption = { id: string; probability: number; tied: boolean };

// The option with the highest raw probability. An exact tie is flagged, and
// "not_enough_yet" wins it, so a tie is never credited to a concept.
export function topOption(p: Probabilities): TopOption {
  const ids = Object.keys(p).sort();
  if (ids.length === 0) throw new Error("No options to rank");
  const highest = Math.max(...ids.map((id) => p[id]));
  const leaders = ids.filter((id) => p[id] === highest);
  const id = leaders.includes(NOT_ENOUGH_ID) ? NOT_ENOUGH_ID : leaders[0];
  return { id, probability: highest, tied: leaders.length > 1 };
}

export function isLocked(p: Probabilities, threshold: number): boolean {
  const top = topOption(p);
  return top.id !== NOT_ENOUGH_ID && top.probability >= threshold;
}

// The two concepts she is stuck between, strongest first, or null.
export function tornPair(p: Probabilities, floor = TORN_FLOOR): [string, string] | null {
  const strong = Object.keys(p)
    .filter((id) => id !== NOT_ENOUGH_ID && p[id] > floor)
    .sort((a, b) => p[b] - p[a] || (a < b ? -1 : 1));
  return strong.length >= 2 ? [strong[0], strong[1]] : null;
}

function logOdds(probability: number): number {
  const clamped = Math.min(0.999, Math.max(0.001, probability));
  return Math.log(clamped / (1 - clamped));
}

// The observed change in one option's log-odds between two calls. It is only a
// difference between two readings. It does not show that any sentence caused it.
export function observedLogOddsChange(before: Probabilities, after: Probabilities, id: string): number {
  if (!Object.hasOwn(before, id) || !Object.hasOwn(after, id)) throw new Error("Unknown option");
  return logOdds(after[id]) - logOdds(before[id]);
}
