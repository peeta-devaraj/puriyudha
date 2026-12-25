// Speaking a line: the steps, and the sound that is sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { newRound, offerTranscript } from "../src/core/round.ts";
import { mixDown, soundProblem, toWav } from "../src/core/sound.ts";
import { askToSpeak, microphoneIsOn, recordingEnded, SILENT, stopSpeaking, voiceFailed, wordsArrived } from "../src/core/voice.ts";
import type { Voice } from "../src/core/voice.ts";
import { CLIP_MAX_BYTES, CLIP_MAX_SECONDS } from "../src/settings.ts";
import { cleanClip } from "../src/speech/wav.ts";
import { card, deck } from "./helpers.ts";

const upTo = (phase: Voice["phase"]): Voice => {
  const asking = askToSpeak(SILENT);
  const recording = microphoneIsOn(asking, 1);
  const reading = recordingEnded(recording, 1);
  return { off: SILENT, asking, recording, reading, checking: wordsArrived(reading, 1, "some words") }[phase];
};

test("ask, record, read, check: each step only from the one before", () => {
  for (const phase of ["asking", "recording", "reading", "checking"] as const) assert.equal(upTo(phase).phase, phase);
  assert.equal(upTo("checking").text, "some words");
  assert.equal(recordingEnded(upTo("asking"), 1).phase, "asking");
  assert.equal(wordsArrived(upTo("recording"), 1, "x").phase, "recording");
  assert.equal(microphoneIsOn(SILENT, 0).phase, "off");
});
test("a second press while something is going on starts nothing new", () => {
  for (const phase of ["asking", "recording", "reading", "checking"] as const) {
    const voice = upTo(phase);
    assert.equal(askToSpeak(voice), voice);
  }
});
for (const phase of ["asking", "recording", "reading", "checking"] as const) {
  test(`cancelled while ${phase}: nothing that arrives later counts`, () => {
    const off = stopSpeaking(upTo(phase));
    assert.deepEqual([off.phase, off.text, off.problem], ["off", "", null]);
    for (const late of [microphoneIsOn(off, 1), recordingEnded(off, 1), wordsArrived(off, 1, "late"), voiceFailed(off, 1, "timeout")]) assert.equal(late, off);
    const again = microphoneIsOn(askToSpeak(off), 3);
    assert.equal(again.phase, "recording");
    assert.equal(recordingEnded(again, 1), again); // the first attempt can't end the second
    assert.equal(voiceFailed(again, 1, "timeout"), again);
  });
}
test("trouble ends the attempt with a reason, and the next one starts clean", () => {
  for (const phase of ["asking", "recording", "reading"] as const) assert.deepEqual(voiceFailed(upTo(phase), 1, "refused").problem, "refused");
  assert.equal(voiceFailed(upTo("checking"), 1, "timeout").phase, "checking"); // words on screen are not lost
  assert.equal(askToSpeak(voiceFailed(upTo("reading"), 1, "timeout")).problem, null);
});
test("no words is a problem to show, never an empty line to confirm", () => {
  const voice = wordsArrived(upTo("reading"), 1, "");
  assert.deepEqual([voice.phase, voice.problem], ["off", "nothing_heard"]);
});
test("words that were heard go nowhere until they are confirmed", () => {
  const round = newRound(card("stack"), deck);
  assert.equal(offerTranscript(round, { text: upTo("checking").text, confirmed: false }).send, null);
  assert.deepEqual(offerTranscript(round, { text: "corrected words", confirmed: true }).send, ["corrected words"]);
});

// ---- Sound ----

const tone = (seconds: number, height = 0.3) => Float32Array.from({ length: Math.round(seconds * 16_000) }, (_, i) => (i % 80 < 40 ? height : -height));
test("what the page builds is exactly what the server takes", () => {
  for (const seconds of [1, 2.5, 12]) {
    const wav = Buffer.from(toWav(tone(seconds)));
    const clip = cleanClip(wav);
    assert.equal(clip.seconds, seconds);
    assert.deepEqual(clip.audio, wav); // nothing in it to clean away
  }
});
test("a clip that ran a moment over is cut to the limit and still accepted", () => {
  const wav = Buffer.from(toWav(tone(CLIP_MAX_SECONDS + 0.3)));
  assert.equal(cleanClip(wav).seconds, CLIP_MAX_SECONDS);
  assert.ok(wav.length <= CLIP_MAX_BYTES);
});
test("samples keep their size and sign, and loud ones are held at the edge", () => {
  const wav = Buffer.from(toWav(Float32Array.from([0, 0.5, -0.5, 1, -1, 3, -3])));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => wav.readInt16LE(44 + i * 2)), [0, 16384, -16383, 32767, -32767, 32767, -32767]);
});
test("useless clips are caught in the page, and never the ones the server would take", () => {
  assert.equal(soundProblem(tone(0.9)), "too_short");
  assert.equal(soundProblem(new Float32Array(0)), "too_short");
  assert.equal(soundProblem(tone(2, 0.01)), "too_quiet");
  assert.equal(soundProblem(new Float32Array(32_000)), "too_quiet");
  for (let height = 0.018; height < 0.022; height += 0.00005) {
    if (soundProblem(tone(1, height)) === null) assert.doesNotThrow(() => cleanClip(Buffer.from(toWav(tone(1, height)))), String(height));
  }
  assert.equal(soundProblem(tone(1, 0.3)), null);
});
test("several channels become one", () => {
  assert.deepEqual([...mixDown([Float32Array.from([1, 0]), Float32Array.from([0, 0.5])])], [0.5, 0.25]);
  assert.equal(mixDown([]).length, 0);
});
