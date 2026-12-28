// What can honestly be said when a round is over. Recognition and facts are two
// separate answers, and neither is ever worked out from the other.
import { THRESHOLD } from "../settings.ts";
import { isLocked, observedLogOddsChange, topOption } from "./belief.ts";
import { readings } from "./round.ts";
import type { Round } from "./round.ts";
import { inARow, t } from "./words.ts";

export type Recognition = {
  result: "recognised" | "wrong_concept" | "not_sure" | "nothing_heard";
  finalGuess: string | null; // from the last answer she gave
  unanswered: boolean; // a clue she was given after that and never answered
  firstRightAt: number | null; // which passed-on line she first named the card after
  wrongGuesses: string[]; // concepts she named on the way that were not the card
  movedMostAt: number | null; // an observation about two readings, not a cause
  movedMostToward: boolean | null;
};

export function recognitionOf(round: Round): Recognition {
  const seen = readings(round);
  const target = round.card.id;
  const guesses = seen.map((p) => (isLocked(p, THRESHOLD) ? topOption(p).id : null));
  const finalGuess = guesses.at(-1) ?? null;
  const firstRight = guesses.indexOf(target);

  // Two readings are needed for a change, so the first line never has one.
  let movedMostAt: number | null = null;
  let largest = 0;
  for (let i = 1; i < seen.length; i++) {
    const change = observedLogOddsChange(seen[i - 1], seen[i], target);
    if (Math.abs(change) > Math.abs(largest)) [largest, movedMostAt] = [change, i + 1];
  }
  return {
    result: seen.length === 0 ? "nothing_heard" : finalGuess === null ? "not_sure" : finalGuess === target ? "recognised" : "wrong_concept",
    finalGuess,
    unanswered: round.lines.some((line) => line.struck === null && line.reading === null),
    firstRightAt: firstRight === -1 ? null : firstRight + 1,
    wrongGuesses: [...new Set(guesses.filter((id): id is string => id !== null && id !== target))],
    movedMostAt,
    movedMostToward: movedMostAt === null ? null : largest > 0,
  };
}

// Where she ended can only be said when her last clue was answered.
export function summaryOf(round: Round, nameOf: (id: string) => string): string {
  const r = recognitionOf(round);
  const card = round.card.name_en;
  const guess = r.finalGuess === null ? "" : nameOf(r.finalGuess);
  const main = r.unanswered
    ? {
        recognised: t("Her last successful guess was your card, {card}.", { card }),
        wrong_concept: t("Her last successful guess was {guess}, and your card was {card}.", { guess, card }),
        not_sure: t("In her last answer she was unsure, and your card was {card}.", { card }),
        nothing_heard: t("She never answered your clue, so there is no guess to look back at. Your card was {card}.", { card }),
      }[r.result]
    : {
        recognised: t("Yes. She ended on the right card, {card}.", { card }),
        wrong_concept: t("Not this time. She ended on {guess}, and your card was {card}.", { guess, card }),
        not_sure: t("Not quite. She ended unsure, and your card was {card}.", { card }),
        nothing_heard: t("She didn't get to hear anything about your card."),
      }[r.result];
  const silence = r.unanswered && r.result !== "nothing_heard" ? ` ${t("She never answered the clue you gave after that, so we can't say where she ended.")}` : "";
  const earlier = r.wrongGuesses.filter((id) => id !== r.finalGuess);
  const way = earlier.length > 0 ? ` ${t("On the way she guessed {ideas}.", { ideas: inARow(earlier.map(nameOf)) })}` : "";
  return main + silence + way;
}

// No checker exists yet, so there is one possible answer. A checker may add others
// later, and only for key points the owner has approved.
export type FactStatus = "not_checked";
export type Facts = { points: { text: string; status: FactStatus }[]; why: string };

export function factsOf(round: Round): Facts {
  const { key_points, key_points_approved } = round.card;
  return {
    points: key_points.map((text) => ({ text, status: "not_checked" })),
    why: key_points_approved
      ? t("Nothing in this version compares the lines with these points. Compare them yourself.")
      : t("These points are a draft and nobody has approved them yet, so your lines were not compared with them."),
  };
}
