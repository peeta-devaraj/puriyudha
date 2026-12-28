// Draws the page from the round. Everything a person typed is set as text, never as HTML.
import { contenders } from "../core/gaze.ts";
import { percent } from "../core/doll.ts";
import { topOption, tornPair } from "../core/belief.ts";
import { linesLeft, passedOn, readings, stateOf } from "../core/round.ts";
import type { FailureKind, Round, RoundLine, RoundState, StateName } from "../core/round.ts";
import type { Probabilities } from "../core/types.ts";
import type { Voice, VoiceProblem } from "../core/voice.ts";
import { inARow, t } from "../core/words.ts";
import { exactPair } from "../learn/comparisons.ts";
import type { Comparison } from "../learn/comparisons.ts";
import { MAX_LINES } from "../settings.ts";
import { $, drawKolam, make, quoted, say } from "./dom.ts";
import { drawStage } from "./stage.ts";

// Trying again won't help: there is nobody left to ask in this round.
export const isOver = (round: Round): boolean => round.failure === "used_up" || round.failure === "closed";

const nameOfState = (name: StateName): string => ({
  ready: t("Listening"),
  thinking: t("Thinking"),
  failed: t("No answer"),
  uncertain: t("Uncertain"),
  likely: t("Likely concept"),
  wrong: t("Wrong guess"),
  revised: t("Revised guess"),
  finished: t("Finished"),
})[name];
const inFull = (failure: FailureKind): string => ({
  timeout: t("She took too long to answer. Your line is still here, and nothing was scored."),
  unreachable: t("She couldn't be reached. Your line is still here, and nothing was scored."),
  bad_reply: t("Her answer made no sense, so it was thrown away. Your line is still here, and nothing was scored."),
  busy: t("She is busy right now. Others may be asking too, perhaps on your network. Wait a few seconds and try again. Your line is still here, and nothing was scored."),
  used_up: t("The spending limit for this game is used up, so she can't answer any more. Nothing was scored for your last line. You can still finish the round."),
  closed: t("Live play is closed, so she can't answer any more. Nothing was scored for your last line. You can still finish the round."),
})[failure];
// Speaking a line is offered on the English page only, so these are in English only.
const VOICE_PROBLEMS: Record<VoiceProblem, string> = {
  refused: "The browser didn't allow the microphone. You can type instead.",
  no_microphone: "The microphone didn't work. You can type instead.",
  too_short: "That was too short. Speak for at least a second, or type instead.",
  too_quiet: "That was almost silent, so it wasn't sent. Check the microphone or type instead.",
  nothing_heard: "No words were heard. Try again or type instead.",
  timeout: "Writing down your words took too long. Try again or type instead.",
  unreachable: "Your words couldn't be written down. Try again or type instead.",
  bad_reply: "What came back made no sense, so it was thrown away. Try again or type instead.",
  busy: "Too many questions at once. Wait a few seconds, or type instead.",
  used_up: "There is nothing left to spend on speech. Try typing instead.",
  closed: "Speech is closed. Try typing instead.",
};

function drawNumbers(reading: Probabilities | undefined, nameOf: (id: string) => string): void {
  const order = reading ? Object.keys(reading).sort((a, b) => reading[b] - reading[a]) : [];
  $("numbers-rows").replaceChildren(
    ...order.map((id) => {
      const row = make("tr");
      row.append(make("td", nameOf(id)), make("td", String(reading![id])));
      return row;
    }),
  );
}

export const inWords = (p: Probabilities, nameOf: (id: string) => string): string => {
  const torn = tornPair(p);
  if (torn) return `${nameOf(torn[0])} ${percent(p[torn[0]])}, ${nameOf(torn[1])} ${percent(p[torn[1]])}`;
  const top = topOption(p);
  return `${nameOf(top.id)} ${percent(top.probability)}`;
};

function stateText({ name, reaction, isCard }: RoundState, round: Round, nameOf: (id: string) => string, isReplay: boolean): string {
  const last = readings(round).at(-1);
  const verdict = isCard && !isReplay ? t("That's your card. Add a line or finish.") : ""; // otherwise the question below, or the caption, says it
  if (name === "finished") return ""; // the look back says it, and there may be no reading at all
  if (name === "ready") return t("She hasn't heard anything yet.");
  if (name === "thinking") return t("One moment.");
  if (name === "failed") return inFull(round.failure!);
  if (name === "uncertain") {
    const others = tornPair(last!) ? [] : contenders(last!).slice(0, -1).reverse();
    const also = others.length > 0 ? ` ${t("She also looked at {ideas}.", { ideas: inARow(others.map((id) => `${nameOf(id)} ${percent(last![id])}`)) })}` : "";
    return `${t("Her top guess: {guess}.", { guess: inWords(last!, nameOf) })}${also} ${t("She names an idea only from 80%.")}`;
  }
  if (name === "revised") return `${t("She changed from {before} to {now}.", { before: nameOf(reaction.previousGuess!), now: inWords(last!, nameOf) })} ${verdict}`.trim();
  return `${t("She thinks it's {guess}.", { guess: inWords(last!, nameOf) })} ${verdict}`.trim();
}

function lineItem(line: RoundLine, nameOf: (id: string) => string): HTMLElement {
  const item = make("li", "", line.struck ? "struck" : "");
  item.append(...(line.origin === "recorded" ? quoted(line.text) : [make(line.struck ? "s" : "span", line.text)]));
  const after = line.struck ?? (line.reading ? t("After this: {guess}.", { guess: inWords(line.reading, nameOf) }) : t("She hasn't answered this line."));
  item.append(make("div", after, "after"));
  return item;
}

// The idea she has in mind instead of the card, and the question that would tell them apart.
export function mixUpIn(round: Round, state: RoundState): string | null {
  const last = readings(round).at(-1);
  if (round.phase !== "listening" || !last || state.isCard) return null;
  return state.reaction.guess ?? tornPair(last)?.find((id) => id !== round.card.id) ?? null;
}
function drawNudge(round: Round, state: RoundState, nameOf: (id: string) => string, isReplay: boolean): Comparison | null {
  const other = isReplay || linesLeft(round) === 0 ? null : mixUpIn(round, state);
  say("nudge", other === null ? "" : t("What is true of {card} but not of {other}?", { card: round.card.name_en, other: nameOf(other) }));
  $("nudge").hidden = other === null;
  const pair = exactPair(round.card.id, other);
  $("difference").hidden = pair === null;
  return pair;
}

export function drawRound(round: Round, nameOf: (id: string) => string, isNewReading: boolean, problem: string, isReplay: boolean): Comparison | null {
  const state = stateOf(round, nameOf);
  const struck = round.lines.at(-1)?.struck != null;
  const text = stateText(state, round, nameOf, isReplay);
  say("card-label", isReplay ? t("Their card") : t("Your card"));
  say("card-name", round.card.name_en);
  say("lines-title", isReplay ? t("Their lines") : t("Your lines"));
  say("card-avoid", round.card.forbidden.join(", "));
  say("bubble", state.reaction.says);
  const now = readings(round).at(-1);
  say("state-name", nameOfState(state.name));
  say("state-text", text);
  say("problem", problem);
  $("state").className = `state ${state.reaction.guess === null || !["likely", "wrong", "revised"].includes(state.name) ? "" : state.isCard ? "is-card" : "is-other"}`;
  $("state").dataset.state = state.name;
  drawNumbers(now, nameOf);
  drawStage({ reading: now, reaction: state.reaction, isThinking: state.name === "thinking", isNew: isNewReading, coversEars: struck });
  $("again").hidden = $("take-back").hidden = state.name !== "failed" || isOver(round);
  $("watch-instead").hidden = state.name !== "failed" || !isOver(round);
  const left = linesLeft(round);
  say("left", isReplay || isOver(round) ? "" : left === 1 ? t("1 line left") : t("{left} lines left", { left }));
  drawKolam($("left-kolam"), Array.from({ length: isReplay ? 3 : MAX_LINES }, (_, i) => (i < passedOn(round).length ? "explained" : "open")));
  $("lines").replaceChildren(...round.lines.map((line) => lineItem(line, nameOf)));
  $("lines-title").hidden = round.lines.length === 0;
  // One spoken summary for a screen reader, instead of thirteen changing numbers.
  const pair = drawNudge(round, state, nameOf, isReplay);
  if (state.name !== "thinking" && state.name !== "finished") say("live", problem || `${nameOfState(state.name)}. ${t("She says: {words}", { words: state.reaction.says })} ${text} ${$("nudge").textContent}`.trim());
  return pair;
}

// `offered` is false while there is nothing to say a line about: she is thinking, or has heard five.
export function drawVoice(voice: Voice, offered: boolean): void {
  const { phase, problem } = voice;
  $("speaking").hidden = phase !== "off" || (!offered && problem === null);
  $("speak-offer").hidden = !offered;
  $("voice").hidden = phase === "off";
  $("recording").hidden = phase === "off" || phase === "checking";
  $("check").hidden = phase !== "checking";
  $("stop").hidden = phase !== "recording";
  $("meter").hidden = phase !== "recording";
  $("recording").dataset.phase = phase;
  const status = { off: "", checking: "", asking: "Waiting for the microphone. Your browser may ask you to allow it.", recording: "Recording", reading: "Writing down what you said" }[phase];
  say("recording-status", status);
  say("voice-problem", phase === "off" && problem ? VOICE_PROBLEMS[problem] : "");
  if (phase === "recording") say("live", "Recording. Press Stop when you are done.");
  else if (phase === "reading" || phase === "asking") say("live", status);
  else if (phase === "checking") say("live", "Check what was heard. She doesn't get it until you tell her.");
  else if (problem) say("live", VOICE_PROBLEMS[problem]);
}
