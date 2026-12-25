// Runs the page: clicks and keys in, one question to the server, the round redrawn.
// Nothing is saved. Closing the page or starting over forgets every line and every sound.
import { stateOf, finish, linesLeft, newRound, offerLine, offerTranscript, takeBack, takeFailure, takeReading, tryAgain } from "../core/round.ts";
import type { FailureKind, Offer, Round } from "../core/round.ts";
import { soundProblem, toWav } from "../core/sound.ts";
import type { Card, Probabilities, Provenance } from "../core/types.ts";
import { askToSpeak, microphoneIsOn, recordingEnded, SILENT, stopSpeaking, voiceFailed, wordsArrived } from "../core/voice.ts";
import type { Voice } from "../core/voice.ts";
import { CLIP_MAX_SECONDS, MODEL, NOT_ENOUGH_ID, PROVENANCE_NOTES } from "../settings.ts";
import { canRecord, problemOf, startRecording } from "./microphone.ts";
import type { Recording } from "./microphone.ts";
import { $, buildWords, drawDebrief, drawDoll, drawRound, drawVoice, isOver } from "./view.ts";

type Replay = { card_id: string; recorded_at: string; commit: string; model: string; provenance: Provenance; steps: { line: string; probabilities: Probabilities }[] };
type Game = { source: "test_data" | "live"; microphone: boolean; open: boolean; deck: Card[]; replay: Replay };

const WAIT_MS = 25_000; // longer than the server's own limit, for when the server itself is gone
const game: Game = await (await fetch("/game.json")).json();
const ids = [...game.deck.map((card) => card.id), NOT_ENOUGH_ID];
const isLive = game.source === "live";
const nameOf = (id: string) => game.deck.find((card) => card.id === id)?.name_en ?? "not enough yet";

let round: Round | null = null;
let isReplay = false;
let step = 0;
let pending: AbortController | null = null;
let voice: Voice = SILENT;
let recording: Recording | null = null;
let hearing: AbortController | null = null;
let clock = 0;

// ---- What is on screen ----

function show(view: "intro" | "round" | "debrief"): void {
  document.body.dataset.view = view;
  $("intro").hidden = view !== "intro";
  $("card").hidden = view === "intro";
  $("round").hidden = view !== "round";
  $("debrief").hidden = view !== "debrief";
  $("numbers").hidden = view === "intro";
  $("recorded").hidden = !isReplay;
  $("take-card").hidden = !game.open;
  $("shut").hidden = game.open;
  $("new-card").hidden = !game.open;
  $("same-card").hidden = !game.open && !isReplay;
  $("where").textContent = isLive
    ? "What you tell her goes to Sarvam, an outside service, to get her guess, so leave out anything private. This game keeps none of it."
    : "This copy runs offline. What you tell her goes to a small program on this computer and nowhere else.";
  const { recorded_at, commit, model, provenance } = game.replay;
  const day = new Date(recorded_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  $("banner").className = isReplay ? "banner recorded-round" : isLive ? "banner live" : "banner";
  $("banner").textContent = isReplay
    ? `RECORDED ROUND, ${day}. Saved replies from ${model}, nothing is live. ${provenance === "human-authored" ? "" : "The lines were written with AI help."}`
    : isLive
      ? "LIVE. Sarvam Prism is guessing. It can be wrong, and a right guess doesn't show that your facts are right."
      : "TEST DATA. An offline stand-in is answering, not Sarvam. Its guesses mean nothing.";
  $("numbers-note").textContent = isReplay
    ? `As received from ${model} in test run 1 at commit ${commit.slice(0, 7)}. ${PROVENANCE_NOTES[provenance]}`
    : isLive
      ? `As received from ${MODEL}, before rounding.`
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
  drawVoice(voice, game.microphone && canRecord() && !isReplay && round.phase === "listening" && linesLeft(round) > 0);
  $("form").hidden = isReplay || voice.phase !== "off" || isOver(round); // one way to answer at a time
}

// ---- Playing ----

const drawCard = (not?: string): Card => {
  const choices = game.deck.filter((card) => card.id !== not);
  return choices[crypto.getRandomValues(new Uint32Array(1))[0] % choices.length];
};

function begin(card: Card, replay: boolean): void {
  pending?.abort();
  silence();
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
  silence();
  round = null;
  isReplay = false;
  $<HTMLTextAreaElement>("line").value = "";
  $("bubble").textContent = "Tell me about it. I'm listening.";
  drawDoll(null, false, true);
  show("intro");
  $("live").textContent = "Back at the start.";
  $(game.open ? "take-card" : "watch").focus();
}

const FAILURES: readonly FailureKind[] = ["timeout", "unreachable", "bad_reply", "busy", "used_up", "closed"];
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
    const failure = failureIn(reply);
    if (failure === "used_up" || failure === "closed") game.open = false; // no new round can be answered either
    return failure;
  } catch (error) {
    return failureFrom(error);
  }
}
const failureIn = (reply: { error?: unknown }): FailureKind => FAILURES.find((kind) => kind === reply.error) ?? "unreachable";
const failureFrom = (error: unknown): FailureKind => (error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "unreachable");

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
  if (isOver(round)) $("finish").focus();
}

function tell(): void {
  if (!round || isReplay) return;
  const box = $<HTMLTextAreaElement>("line");
  const offer = offerLine(round, { text: box.value, origin: "typed" });
  if (offer.send !== null) box.value = ""; // a refused line stays, so it can be reworded
  voice = stopSpeaking(voice); // an old microphone problem is no longer news
  void play(offer, ask);
  box.focus();
}

// ---- Speaking: record, read, check. Only tellHeard() can pass words on, and only when pressed. ----

function setVoice(next: Voice): void {
  const [before, now] = [voice.phase, next.phase];
  voice = next;
  if (now !== "recording") clearInterval(clock);
  draw();
  if (before === now) return;
  if (now === "recording") $("stop").focus();
  if (now === "checking") {
    const box = $<HTMLTextAreaElement>("transcript");
    box.value = voice.text;
    box.focus();
  }
  if (now === "off" && round?.phase === "listening") $(voice.problem && game.microphone ? "speak" : "line").focus();
}

// Turns the microphone off and forgets the sound, whatever stage it was at.
function silence(): void {
  recording?.cancel();
  recording = null;
  hearing?.abort();
  clearInterval(clock);
  voice = stopSpeaking(voice);
  $<HTMLTextAreaElement>("transcript").value = "";
}

async function speak(): Promise<void> {
  if (!round || voice.phase !== "off") return;
  setVoice(askToSpeak(voice));
  const { ticket } = voice;
  const isCurrent = () => voice.ticket === ticket && voice.phase !== "off";
  try {
    const started = await startRecording(isCurrent);
    if (started === null) return;
    recording = started;
  } catch (error) {
    return setVoice(voiceFailed(voice, ticket, problemOf(error)));
  }
  const startedAt = performance.now();
  const tick = () => {
    const seconds = (performance.now() - startedAt) / 1_000;
    $("seconds").textContent = `${Math.min(CLIP_MAX_SECONDS, Math.floor(seconds))} of ${CLIP_MAX_SECONDS} seconds`;
    $("level").style.setProperty("--level", String(recording?.level() ?? 0));
    if (seconds >= CLIP_MAX_SECONDS) void endRecording();
  };
  setVoice(microphoneIsOn(voice, ticket));
  tick();
  clock = window.setInterval(tick, 100);
}

async function endRecording(): Promise<void> {
  if (voice.phase !== "recording" || recording === null) return;
  const { ticket } = voice;
  const ending = recording;
  recording = null;
  setVoice(recordingEnded(voice, ticket));
  try {
    const samples = await ending.stop();
    const problem = soundProblem(samples);
    if (problem !== null) return setVoice(voiceFailed(voice, ticket, problem));
    if (voice.ticket !== ticket) return; // cancelled, so nothing is sent
    const heard = await writeDown(toWav(samples));
    if ("failure" in heard && (heard.failure === "used_up" || heard.failure === "closed")) game.microphone = false; // typing costs less and may still work
    setVoice("text" in heard ? wordsArrived(voice, ticket, heard.text) : voiceFailed(voice, ticket, heard.failure));
  } catch {
    setVoice(voiceFailed(voice, ticket, "no_microphone"));
  }
}

async function writeDown(wav: Uint8Array): Promise<{ text: string } | { failure: FailureKind }> {
  hearing = new AbortController();
  const signal = AbortSignal.any([hearing.signal, AbortSignal.timeout(WAIT_MS)]);
  try {
    const response = await fetch("/api/hear", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav as BlobPart, signal });
    const reply = await response.json();
    if (!response.ok) return { failure: failureIn(reply) };
    return typeof reply.transcript === "string" ? { text: reply.transcript } : { failure: "bad_reply" };
  } catch (error) {
    return { failure: failureFrom(error) };
  }
}

function tellHeard(): void {
  if (!round || voice.phase !== "checking") return;
  const offer = offerTranscript(round, { text: $<HTMLTextAreaElement>("transcript").value, confirmed: true });
  if (offer.send !== null) silence(); // a refused line stays, so it can be put right
  void play(offer, ask);
  $(offer.send === null ? "transcript" : "line").focus();
}

function dropVoice(): void {
  silence();
  draw();
  $("speak").focus();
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
  silence();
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
$("watch-instead").addEventListener("click", watch);
$("speak").addEventListener("click", () => void speak());
$("stop").addEventListener("click", () => void endRecording());
$("cancel").addEventListener("click", dropVoice);
$("throw-away").addEventListener("click", dropVoice);
$("check").addEventListener("submit", (event) => {
  event.preventDefault();
  tellHeard();
});
$("voice").addEventListener("keydown", (event) => {
  if (event.key === "Escape") dropVoice();
});
addEventListener("pagehide", silence);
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
