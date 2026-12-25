// Draws the page from the round. Everything a person typed is set as text, never as HTML.
import { factsOf, recognitionOf, summaryOf } from "../core/debrief.ts";
import { percent } from "../core/doll.ts";
import { topOption, tornPair } from "../core/belief.ts";
import { linesLeft, readings, stateOf } from "../core/round.ts";
import type { FailureKind, Round, RoundLine, RoundState, StateName } from "../core/round.ts";
import type { Card, Probabilities } from "../core/types.ts";
import type { Voice, VoiceProblem } from "../core/voice.ts";
import { NOT_ENOUGH_ID } from "../settings.ts";

// Trying again won't help: there is nobody left to ask in this round.
export const isOver = (round: Round): boolean => round.failure === "used_up" || round.failure === "closed";

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const make = (tag: string, text = "", className = "") => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
};
const say = (id: string, text: string) => {
  if ($(id).textContent !== text) $(id).textContent = text;
};

const GROUPS: Record<string, string> = {
  model_fit: "How well a model learned",
  scores: "How good its guesses are",
  repetition: "Doing something many times",
  structures: "Keeping things in order",
};
const STATE_NAMES: Record<StateName, string> = {
  ready: "Listening",
  thinking: "Thinking",
  failed: "No answer",
  uncertain: "Uncertain",
  likely: "Likely concept",
  wrong: "Wrong guess",
  revised: "Revised guess",
  finished: "Finished",
};
const FAILURES: Record<FailureKind, string> = {
  timeout: "She took too long to answer. Your line is still here, and nothing was scored.",
  unreachable: "She couldn't be reached. Your line is still here, and nothing was scored.",
  bad_reply: "Her answer made no sense, so it was thrown away. Your line is still here, and nothing was scored.",
  busy: "Too many questions at once. Wait a few seconds and try again. Your line is still here, and nothing was scored.",
  used_up: "The spending limit for this game is used up, so she can't answer any more. Nothing was scored for your last line. You can still finish the round.",
  closed: "Live play is closed, so she can't answer any more. Nothing was scored for your last line. You can still finish the round.",
};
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

const words = new Map<string, HTMLElement>();
export function buildWords(deck: readonly Card[]): void {
  const add = (word: HTMLElement, id: string, name: string) => {
    word.append(make("span", name, "name"), make("span", "", "number"));
    words.set(id, word);
  };
  for (const [i, group] of Object.keys(GROUPS).entries()) {
    const list = make("ul");
    for (const card of deck.filter((c) => c.group === group)) {
      const word = make("li", "", "word");
      add(word, card.id, card.name_en);
      list.append(word);
    }
    $(i < 2 ? "words-left" : "words-right").append(make("h3", GROUPS[group]), list);
  }
  add($("not-enough"), NOT_ENOUGH_ID, "not enough yet");
}

function drawReading(reading: Probabilities | undefined, nameOf: (id: string) => string): void {
  for (const [id, word] of words) {
    word.style.setProperty("--p", String(reading?.[id] ?? 0));
    word.querySelector(".number")!.textContent = reading ? percent(reading[id]) : "";
  }
  const order = reading ? Object.keys(reading).sort((a, b) => reading[b] - reading[a]) : [];
  $("numbers-rows").replaceChildren(
    ...order.map((id) => {
      const row = make("tr");
      row.append(make("td", nameOf(id)), make("td", String(reading![id])));
      return row;
    }),
  );
}

const inWords = (p: Probabilities, nameOf: (id: string) => string): string => {
  const torn = tornPair(p);
  if (torn) return `${nameOf(torn[0])} ${percent(p[torn[0]])}, ${nameOf(torn[1])} ${percent(p[torn[1]])}`;
  const top = topOption(p);
  return `${nameOf(top.id)} ${percent(top.probability)}`;
};

function stateText({ name, reaction, isCard }: RoundState, round: Round, nameOf: (id: string) => string): string {
  const last = readings(round).at(-1);
  const verdict = isCard
    ? "That's your card. Add a line or finish."
    : `Your card is ${round.card.name_en}. Add a line to change her mind.`;
  if (name === "ready") return "She hasn't heard anything yet.";
  if (name === "thinking") return "One moment.";
  if (name === "failed") return FAILURES[round.failure!];
  if (name === "uncertain") return `Her top guess: ${inWords(last!, nameOf)}. She names an idea only from 80%.`;
  if (name === "revised") return `She changed from ${nameOf(reaction.previousGuess!)} to ${inWords(last!, nameOf)}. ${verdict}`;
  return `She thinks it's ${inWords(last!, nameOf)}. ${verdict}`;
}

function lineItem(line: RoundLine, nameOf: (id: string) => string, note = ""): HTMLElement {
  const item = make("li", "", line.struck ? "struck" : "");
  item.append(line.struck ? make("s", line.text) : make("span", line.text));
  const after = line.struck ?? (line.reading ? `After this: ${inWords(line.reading, nameOf)}.${note}` : "She hasn't answered this line.");
  item.append(make("div", after, "after"));
  return item;
}

export function drawDoll(state: RoundState | null, lineWasStruck: boolean, isNew: boolean): void {
  const doll = $("doll");
  doll.querySelector<SVGElement>(".head")!.style.setProperty("--sway", String(state?.reaction.sway ?? 1));
  doll.classList.toggle("ears", lineWasStruck);
  if (!isNew) return;
  doll.classList.remove("nod", "rethink");
  if (!state?.reaction.guess) return;
  void doll.getBoundingClientRect(); // lets the same nod play again
  doll.classList.add(state.reaction.revised ? "rethink" : "nod");
}

export function drawRound(round: Round, nameOf: (id: string) => string, isNewReading: boolean, problem: string, isReplay: boolean): void {
  const state = stateOf(round, nameOf);
  const struck = round.lines.at(-1)?.struck != null;
  const text = stateText(state, round, nameOf);
  say("card-name", round.card.name_en);
  say("card-avoid", round.card.forbidden.join(", "));
  say("bubble", state.reaction.says);
  say("state-name", STATE_NAMES[state.name]);
  say("state-text", text);
  say("problem", problem);
  $("state").className = `state ${state.reaction.guess === null || !["likely", "wrong", "revised"].includes(state.name) ? "" : state.isCard ? "is-card" : "is-other"}`;
  $("state").dataset.state = state.name;
  drawReading(readings(round).at(-1), nameOf);
  drawDoll(state, struck, isNewReading);
  $("again").hidden = $("take-back").hidden = state.name !== "failed" || isOver(round);
  $("watch-instead").hidden = state.name !== "failed" || !isOver(round);
  const left = linesLeft(round);
  say("left", isReplay || isOver(round) ? "" : left === 1 ? "1 line left" : `${left} lines left`);
  $("lines").replaceChildren(...round.lines.map((line) => lineItem(line, nameOf)));
  $("lines-title").hidden = round.lines.length === 0;
  // One spoken summary for a screen reader, instead of thirteen changing numbers.
  if (state.name !== "thinking") say("live", problem || `${STATE_NAMES[state.name]}. She says: ${state.reaction.says} ${text}`);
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

export function drawDebrief(round: Round, nameOf: (id: string) => string): void {
  const r = recognitionOf(round);
  const summary = summaryOf(round, nameOf);
  say("recognition", summary);
  let heard = 0;
  $("debrief-lines").replaceChildren(
    ...round.lines.map((line) => {
      if (line.reading) heard++;
      const most = line.reading && heard === r.movedMostAt;
      return lineItem(line, nameOf, most ? ` Her guess moved most here, ${r.movedMostToward ? "toward" : "away from"} your card.` : "");
    }),
  );
  const facts = factsOf(round);
  say("facts-why", facts.why);
  $("facts").replaceChildren(
    ...facts.points.map((point) => {
      const item = make("li");
      item.append(make("span", point.text), make("span", "Not checked", "status"));
      return item;
    }),
  );
  $<HTMLAnchorElement>("source").href = round.card.source_url;
  say("live", `Finished. ${summary} The facts were not checked.`);
}
