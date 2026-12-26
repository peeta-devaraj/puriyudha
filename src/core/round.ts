// One quick round, as plain data. Typed lines, confirmed transcripts and recorded
// lines all go through offerLine. Nothing here ends a round except finish().
import { MAX_LINE_CHARACTERS, MAX_LINES } from "../settings.ts";
import { react } from "./doll.ts";
import type { Reaction } from "./doll.ts";
import { findForbidden } from "./guard.ts";
import { looksLikeInstruction } from "./instructions.ts";
import { isTooLong, tidyLine } from "./lines.ts";
import type { Card, Probabilities } from "./types.ts";
import { inARow, t } from "./words.ts";

export type Origin = "typed" | "confirmed_transcript" | "recorded";
export type FailureKind = "timeout" | "unreachable" | "bad_reply" | "busy" | "used_up" | "closed";
export type RoundLine = {
  text: string;
  origin: Origin;
  struck: string | null; // why it was not passed on. She never learns that it existed
  reading: Probabilities | null; // what she thought after hearing it
};
export type Round = {
  card: Card;
  deck: readonly Card[];
  phase: "listening" | "thinking" | "failed" | "finished";
  turn: number; // a reply counts only if it belongs to the current turn
  lines: readonly RoundLine[];
  failure: FailureKind | null;
};

export const newRound = (card: Card, deck: readonly Card[]): Round => ({ card, deck, phase: "listening", turn: 0, lines: [], failure: null });

export const passedOn = (round: Round): string[] => round.lines.filter((line) => line.struck === null).map((line) => line.text);
export const readings = (round: Round): Probabilities[] => round.lines.flatMap((line) => (line.reading ? [line.reading] : []));
export const linesLeft = (round: Round): number => MAX_LINES - passedOn(round).length;

export type Offer = {
  round: Round;
  send: string[] | null; // everything she has heard so far, or null when nothing is sent
  problem: string | null; // for the player only
};

export function offerLine(round: Round, given: { text: string; origin: Origin }): Offer {
  const stay = (problem: string): Offer => ({ round, send: null, problem });
  const text = tidyLine(given.text);
  if (round.phase === "finished") return stay(t("This round is finished."));
  if (round.phase === "thinking") return stay(t("She is still thinking about your last line."));
  if (round.phase === "failed") return stay(t("She hasn't answered your last line. Try it again or take it back."));
  if (text === "") return stay(t("Write something about your card first."));
  if (isTooLong(text)) return stay(t("Keep a line to {most} characters. You can add another one after it.", { most: MAX_LINE_CHARACTERS }));
  if (linesLeft(round) === 0) return stay(t("She has heard all {most} lines. Finish the round to look back at it.", { most: MAX_LINES }));

  const said = findForbidden(text, round.card);
  const struck =
    said.length > 0 ? t("You said {words}, so she didn't hear this line.", { words: inARow(said.map((word) => `"${word}"`)) })
    : looksLikeInstruction(text, round.deck) ? t("This tells her what to answer instead of describing your card, so she didn't hear it.")
    : null;
  const lines = [...round.lines, { text, origin: given.origin, struck, reading: null }];
  if (struck !== null) return { round: { ...round, lines }, send: null, problem: struck };
  const next: Round = { ...round, lines, phase: "thinking", turn: round.turn + 1 };
  return { round: next, send: passedOn(next), problem: null };
}

// A transcript becomes a line only after the speaker has confirmed or corrected it.
export function offerTranscript(round: Round, transcript: { text: string; confirmed: boolean }): Offer {
  if (transcript.confirmed !== true) return { round, send: null, problem: t("Check what was heard before she gets it.") };
  return offerLine(round, { text: transcript.text, origin: "confirmed_transcript" });
}

// Replies that arrive after a reset, a retry or the end of the round change nothing.
export function takeReading(round: Round, turn: number, reading: Probabilities): Round {
  if (round.phase !== "thinking" || turn !== round.turn) return round;
  return { ...round, phase: "listening", lines: round.lines.with(-1, { ...round.lines.at(-1)!, reading }) };
}
export function takeFailure(round: Round, turn: number, failure: FailureKind): Round {
  return round.phase !== "thinking" || turn !== round.turn ? round : { ...round, phase: "failed", failure };
}

export function tryAgain(round: Round): Offer {
  if (round.phase !== "failed") return { round, send: null, problem: null };
  const next: Round = { ...round, phase: "thinking", failure: null, turn: round.turn + 1 };
  return { round: next, send: passedOn(next), problem: null };
}
export const takeBack = (round: Round): Round =>
  round.phase !== "failed" ? round : { ...round, phase: "listening", failure: null, lines: round.lines.slice(0, -1) };

export const finish = (round: Round): Round => (round.phase === "finished" ? round : { ...round, phase: "finished", failure: null });

// ---- What the page says. This part knows the card. She does not. ----

export type StateName = "ready" | "thinking" | "failed" | "uncertain" | "likely" | "wrong" | "revised" | "finished";
export type RoundState = { name: StateName; reaction: Reaction; isCard: boolean };

export function stateOf(round: Round, nameOf: (id: string) => string): RoundState {
  const seen = readings(round);
  const reaction = react(seen, nameOf);
  const isCard = reaction.guess === round.card.id;
  const name: StateName =
    round.phase === "finished" || round.phase === "thinking" || round.phase === "failed" ? round.phase
    : seen.length === 0 ? "ready"
    : reaction.guess === null ? "uncertain"
    : reaction.revised ? "revised"
    : isCard ? "likely"
    : "wrong";
  return { name, reaction, isCard };
}
