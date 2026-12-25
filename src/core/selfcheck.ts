// The player's own check of what they explained. It gets the card's approved points and
// the lines she heard, and nothing else: no reading, no guess, no probability. So her
// guess can't change it, and nothing here can turn into a grade.
import type { Round } from "./round.ts";

export type Mark = "explained" | "missed" | "unsure";
export type Point = { text: string; mark: Mark | null; evidence: readonly number[] }; // evidence: which lines say it
export type SelfCheck = { lines: readonly string[]; points: readonly Point[] };

// A line she never heard, or never answered, is no evidence for anything.
export const linesHeard = (round: Round): string[] => round.lines.filter((line) => line.reading !== null).map((line) => line.text);

export const newSelfCheck = (points: readonly string[], lines: readonly string[]): SelfCheck => ({
  lines,
  points: points.map((text) => ({ text, mark: null, evidence: [] })),
});

const change = (check: SelfCheck, at: number, next: Partial<Point>): SelfCheck =>
  check.points[at] === undefined ? check : { ...check, points: check.points.with(at, { ...check.points[at], ...next }) };

export const setMark = (check: SelfCheck, at: number, mark: Mark): SelfCheck =>
  change(check, at, mark === "explained" ? { mark } : { mark, evidence: [] });

export function toggleEvidence(check: SelfCheck, at: number, line: number): SelfCheck {
  const point = check.points[at];
  if (point?.mark !== "explained" || check.lines[line] === undefined) return check;
  const evidence = point.evidence.includes(line) ? point.evidence.filter((other) => other !== line) : [...point.evidence, line].sort((a, b) => a - b);
  return change(check, at, { evidence });
}

// "I explained it" counts only with a line beside it. Whether the line fits is the player's call.
export const settledMark = (point: Point): Mark | null => (point.mark === "explained" && point.evidence.length === 0 ? null : point.mark);
export const marksOf = (check: SelfCheck): (Mark | null)[] => check.points.map(settledMark);
export const toRevisit = (check: SelfCheck): string[] => check.points.filter((point) => settledMark(point) !== "explained").map((point) => point.text);

// ---- More than one try at a card. Kept while the page is open, and nowhere else. ----

export type Tries = Readonly<Record<string, readonly SelfCheck[]>>;
export const addTry = (tries: Tries, cardId: string, check: SelfCheck): Tries => ({ ...tries, [cardId]: [...(tries[cardId] ?? []), check] });
export const lastTry = (tries: Tries, cardId: string): SelfCheck | null => tries[cardId]?.at(-1) ?? null;

export type Step = { text: string; before: Mark | null; now: Mark | null; closed: boolean };
export const sinceLastTime = (before: SelfCheck, now: SelfCheck): Step[] =>
  now.points.map((point, i) => {
    const [then, today] = [before.points[i] ? settledMark(before.points[i]) : null, settledMark(point)];
    return { text: point.text, before: then, now: today, closed: today === "explained" && then !== "explained" };
  });
