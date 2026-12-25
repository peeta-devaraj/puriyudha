// Runs the page: clicks and keys in, one question to the server, the round redrawn.
// Nothing is saved. Closing the page or starting over forgets every line.
import { stateOf, finish, newRound, offerLine, takeBack, takeFailure, takeReading, tryAgain } from "../core/round.ts";
import type { FailureKind, Offer, Round } from "../core/round.ts";
import type { Card, Probabilities, Provenance } from "../core/types.ts";
import { NOT_ENOUGH_ID, PROVENANCE_NOTES } from "../settings.ts";
import { $, buildWords, drawDebrief, drawDoll, drawRound } from "./view.ts";

type Replay = { card_id: string; recorded_at: string; commit: string; model: string; provenance: Provenance; steps: { line: string; probabilities: Probabilities }[] };
type Game = { source: "test_data"; deck: Card[]; replay: Replay };

const WAIT_MS = 15_000; // longer than the server's own limit, for when the server itself is gone
const game: Game = await (await fetch("/game.json")).json();
const ids = [...game.deck.map((card) => card.id), NOT_ENOUGH_ID];
const nameOf = (id: string) => game.deck.find((card) => card.id === id)?.name_en ?? "not enough yet";

let round: Round | null = null;
let isReplay = false;
let step = 0;
let pending: AbortController | null = null;

// ---- What is on screen ----

function show(view: "intro" | "round" | "debrief"): void {
  document.body.dataset.view = view;
  $("intro").hidden = view !== "intro";
  $("card").hidden = view === "intro";
  $("round").hidden = view !== "round";
  $("debrief").hidden = view !== "debrief";
  $("numbers").hidden = view === "intro";
  $("form").hidden = isReplay;
  $("recorded").hidden = !isReplay;
  const { recorded_at, commit, model, provenance } = game.replay;
  const day = new Date(recorded_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  $("banner").className = isReplay ? "banner recorded-round" : "banner";
  $("banner").textContent = isReplay
    ? `RECORDED ROUND, ${day}. Saved replies from ${model}, nothing is live. ${provenance === "human-authored" ? "" : "The lines were written with AI help."}`
    : "TEST DATA. An offline stand-in is answering, not Sarvam. Its guesses mean nothing.";
  $("numbers-note").textContent = isReplay
    ? `As received from ${model} in test run 1 at commit ${commit.slice(0, 7)}. ${PROVENANCE_NOTES[provenance]}`
    : "As received, before rounding. These come from the offline stand-in.";
}

function draw(isNewReading = false, problem = ""): void {
  if (!round) return;
  if (isReplay) {
    const next = game.replay.steps[step];
    $("recorded-line").textContent = next ? next.line : "That was the last recorded line. Finish the round to look back at it.";
    $("next").hidden = !next;
  }
  drawRound(round, nameOf, isNewReading, problem, isReplay);
}

// ---- Playing ----

const drawCard = (not?: string): Card => {
  const choices = game.deck.filter((card) => card.id !== not);
  return choices[crypto.getRandomValues(new Uint32Array(1))[0] % choices.length];
};

function begin(card: Card, replay: boolean): void {
  pending?.abort();
  round = newRound(card, game.deck);
  isReplay = replay;
  step = 0;
  $<HTMLTextAreaElement>("line").value = "";
  $<HTMLDetailsElement>("numbers").open = false;
  show("round");
  draw();
  $(replay ? "next" : "line").focus();
}

function goHome(): void {
  pending?.abort();
  round = null;
  isReplay = false;
  $<HTMLTextAreaElement>("line").value = "";
  $("bubble").textContent = "Tell me about it. I'm listening.";
  drawDoll(null, false, true);
  show("intro");
  $("live").textContent = "Back at the start.";
  $("take-card").focus();
}

const isReading = (value: unknown): value is Probabilities =>
  value !== null && typeof value === "object" && Object.keys(value).length === ids.length &&
  ids.every((id) => { const p = (value as Record<string, unknown>)[id]; return typeof p === "number" && p >= 0 && p <= 1; });

async function ask(lines: string[]): Promise<Probabilities | FailureKind> {
  pending = new AbortController();
  const signal = AbortSignal.any([pending.signal, AbortSignal.timeout(WAIT_MS)]);
  try {
    const response = await fetch("/api/believe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines }), signal });
    const reply = await response.json();
    if (response.ok) return isReading(reply.probabilities) ? reply.probabilities : "bad_reply";
    return ["timeout", "bad_reply", "closed"].includes(reply.error) ? reply.error : "unreachable";
  } catch (error) {
    return error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "unreachable";
  }
}

// Every line that is passed on ends up here, whatever its origin.
async function play(offer: Offer, answer: (lines: string[]) => Promise<Probabilities | FailureKind>): Promise<void> {
  round = offer.round;
  draw(false, offer.problem ?? "");
  if (offer.send === null) return;
  const asked = round;
  const result = await answer(offer.send);
  if (round !== asked) return; // a late reply: that round was finished, reset or replaced
  round = typeof result === "string" ? takeFailure(asked, asked.turn, result) : takeReading(asked, asked.turn, result);
  draw(typeof result !== "string");
}

function tell(): void {
  if (!round || isReplay) return;
  const box = $<HTMLTextAreaElement>("line");
  const offer = offerLine(round, { text: box.value, origin: "typed" });
  if (offer.send !== null) box.value = ""; // a refused line stays, so it can be reworded
  void play(offer, ask);
  box.focus();
}

function playNext(): void {
  const next = game.replay.steps[step];
  if (!round || !isReplay || !next) return;
  step++;
  void play(offerLine(round, { text: next.line, origin: "recorded" }), async () => next.probabilities);
  if (!game.replay.steps[step]) $("finish").focus();
}

function end(): void {
  if (!round) return;
  pending?.abort();
  round = finish(round);
  drawRound(round, nameOf, false, "", isReplay);
  $("same-card").textContent = isReplay ? "Watch it again" : "Same card again";
  show("debrief");
  drawDoll({ ...stateOf(round, nameOf), name: "finished" }, false, false);
  drawDebrief(round, nameOf);
  $("debrief-title").focus();
}

// ---- Buttons and keys ----

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  tell();
});
$("line").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return; // Enter may be finishing a Tamil word
  event.preventDefault();
  tell();
});
const watch = () => begin(game.deck.find((card) => card.id === game.replay.card_id)!, true);
$("take-card").addEventListener("click", () => begin(drawCard(), false));
$("watch").addEventListener("click", watch);
$("next").addEventListener("click", playNext);
$("finish").addEventListener("click", end);
$("reset").addEventListener("click", goHome);
$("home").addEventListener("click", goHome);
$("again").addEventListener("click", () => {
  if (round) void play(tryAgain(round), ask);
  $("line").focus();
});
$("take-back").addEventListener("click", () => {
  if (!round) return;
  $<HTMLTextAreaElement>("line").value = round.lines.at(-1)?.text ?? "";
  round = takeBack(round);
  draw();
  $("line").focus();
});
$("same-card").addEventListener("click", () => (isReplay ? watch() : begin(round!.card, false)));
$("new-card").addEventListener("click", () => begin(drawCard(isReplay ? undefined : round?.card.id), false));

buildWords(game.deck);
$("bubble").textContent = "Tell me about it. I'm listening.";
drawDoll(null, false, true);
show("intro");
