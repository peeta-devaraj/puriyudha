import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isTooLong, splitLine, tidyLine } from "../src/core/lines.ts";
import { MICRO_INR, PRICE_INR_PER_AUDIO_MINUTE, PRICE_INR_PER_MILLION_INPUT_TOKENS, RESERVE_MARGIN, SPEECH_CONCEPTS } from "../src/settings.ts";
import { checkSpeech } from "../src/speech/gate.ts";
import { appendSpeechEvent, audioMicroInr, reserveSpeech, settleSpeech, SPEECH_LIMITS, summariseSpeech } from "../src/speech/ledger.ts";
import { clipSlots, hearJobs, linesOfTake, maskNames, takes } from "../src/speech/plan.ts";
import { buildHearForm, parseHearResponse } from "../src/speech/saaras.ts";
import { readSheet, writeSheet } from "../src/speech/sheet.ts";
import { cleanClip } from "../src/speech/wav.ts";
import { card, deck, KEY, tempFolder } from "./helpers.ts";
import { wav } from "./speech-helpers.ts";

test("one concept is taken from each group of look-alikes", () => {
  assert.equal(SPEECH_CONCEPTS.length, 4);
  assert.equal(new Set(SPEECH_CONCEPTS.map((id) => card(id).group)).size, 4);
});

test("the plan is 16 clips, 24 transcriptions and 12 takes", () => {
  assert.equal(clipSlots().length, 16);
  const jobs = hearJobs();
  const count = (mode: string) => jobs.filter((j) => j.mode === mode).length;
  assert.deepEqual([count("codemix"), count("translate"), count("transcribe")], [8, 8, 8]);
  assert.equal(takes().length, 12);
  for (const { slot, mode } of jobs) assert.equal(slot.language === "en", mode === "transcribe");
});

test("a clean clip keeps the sound and loses every title", () => {
  const { audio, seconds } = cleanClip(wav({ title: "My talk about recursion", tag: 7 }));
  assert.equal(seconds, 2);
  assert.equal(audio.length, 44 + 2 * 32_000);
  assert.equal(audio.includes("recursion"), false);
  assert.equal(audio.readInt16LE(46), 7);
  assert.deepEqual(cleanClip(audio).audio, audio);
});

const BAD_CLIPS: [string, Buffer, RegExp][] = [
  ["another sample rate", wav({ rate: 8_000 }), /not 16 kHz/],
  ["two channels", wav({ channels: 2 }), /not 16 kHz/],
  ["another sample size", wav({ bits: 8 }), /not 16 kHz/],
  ["a compressed format", wav({ format: 85 }), /not 16 kHz/],
  ["over 12 s", wav({ seconds: 12.1 }), /12\.1 s, over 12/],
  ["under 1 s", wav({ seconds: 0.9 }), /under 1 second/],
  ["silence", wav({ peak: 10 }), /almost silent/],
  ["another kind of file", Buffer.from("not a sound file at all"), /not a WAV/],
  ["nothing", Buffer.alloc(0), /not a WAV/],
  ["a cut-off file", wav().subarray(0, 5_000), /cut off/],
  ["too many bytes", wav({ seconds: 13 }), /over 400000 bytes/],
];
for (const [what, file, reason] of BAD_CLIPS) {
  test(`a clip is refused: ${what}`, () => assert.throws(() => cleanClip(file), { name: "ClipRefused", message: reason }));
}
test("a clip of exactly 12 s is accepted", () => assert.equal(cleanClip(wav({ seconds: 12 })).seconds, 12));

test("a request to Saaras holds five fields and no hint", async () => {
  const { audio } = cleanClip(wav());
  const form = buildHearForm(audio, "codemix", "ta-en");
  assert.deepEqual([...form.keys()], ["file", "model", "mode", "language_code"]);
  assert.deepEqual([form.get("model"), form.get("mode"), form.get("language_code")], ["saaras:v4", "codemix", "ta-IN"]);
  const file = form.get("file") as File;
  assert.equal(file.name, "clip.wav");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), audio);
  assert.equal(buildHearForm(audio, "transcribe", "en").get("language_code"), "en-IN");
});

test("a Saaras reply is read strictly", () => {
  assert.equal(parseHearResponse({ transcript: "  one\n two\t" }), "one two");
  assert.equal(parseHearResponse({ transcript: "" }), "");
  assert.equal(parseHearResponse({ transcript: "x".repeat(6_000) }).length, 6_000); // never cut and never thrown away
  for (const bad of [null, undefined, {}, [], "text", { transcript: 4 }, { transcript: null }]) {
    assert.throws(() => parseHearResponse(bad), { name: "SaarasError" });
  }
});

test("lines are tidied, and long ones are split without losing a word", () => {
  assert.equal(tidyLine(" a\u0000b\r\n  c "), "a b c");
  const long = Array.from({ length: 90 }, (_, i) => `word${i}`).join(" ");
  const parts = splitLine(long);
  assert.ok(parts.length > 1 && parts.every((part) => !isTooLong(part)));
  assert.equal(parts.join(" "), long);
  const solid = "ழ".repeat(450);
  assert.deepEqual(splitLine(solid).map((p) => [...p].length), [200, 200, 50]);
  assert.deepEqual(splitLine("   "), []);
});

test("a name that only the translator used is masked, for any card in the deck", () => {
  assert.equal(maskNames("this is Recursion, not a linked  list", "function thannaiye koopidum", deck), "this is [term], not a [term]");
  assert.equal(maskNames("a queue is a line", "queue oru line maadhiri", deck), "a queue is a line");
  assert.equal(maskNames("nothing to hide", "edhuvum illa", deck), "nothing to hide");
});

test("the mask is applied to a translation, judged by what the speaker said", () => {
  const take = { concept: "recursion", language: "ta-en", mode: "translate" } as const;
  assert.deepEqual(linesOfTake(take, ["that is recursion, not a loop"], ["loop illa, adhe velai"], deck).lines, ["that is [term], not a loop"]);
  assert.deepEqual(linesOfTake({ ...take, mode: "codemix" }, ["loop illa"], ["loop illa"], deck).lines, ["loop illa"]);
});

test("a speaker who says the name is not sent, and is told apart from silence", () => {
  const take = { concept: "recursion", language: "ta-en", mode: "translate" } as const;
  const result = linesOfTake(take, ["it is recursion", "it calls the smaller one"], ["idhu recursion dhaan", "chinna onna koopidum"], deck);
  assert.deepEqual(result, { lines: ["it calls the smaller one"], dropped: 1, silent: 0 });
  assert.deepEqual(linesOfTake({ ...take, mode: "codemix" }, ["", "chinna onna"], ["", "chinna onna"], deck), { lines: ["chinna onna"], dropped: 0, silent: 1 });
});

const sheetTakes = [{ take: takes()[0], heard: ["one: two", ""] }, { take: takes()[1], heard: ["three", "four"] }];
const sheetText = () => writeSheet(sheetTakes.map((t) => ({ ...t, fixed: t.heard })));

test("an untouched sheet reads back exactly", () => {
  assert.deepEqual(readSheet(sheetText(), sheetTakes), { fixed: sheetTakes.map((t) => t.heard), problems: [] });
  assert.deepEqual(readSheet(`\uFEFF${sheetText().replaceAll("\n", "\r\n")}`, sheetTakes).problems, []);
});
test("a correction is read from the fixed line only", () => {
  const { fixed } = readSheet(sheetText().replace("fixed 1: three", "fixed 1:  tree  house "), sheetTakes);
  assert.deepEqual(fixed, [["one: two", ""], ["tree house", "four"]]);
});
for (const [what, edit] of [
  ["the heard line was changed", (s: string) => s.replace("heard 1: three", "heard 1: tree")],
  ["a fixed line was deleted", (s: string) => s.replace("fixed 2: four\n", "")],
  ["a line was broken in two", (s: string) => s.replace("fixed 2: four", "fixed 2: fo\nur")],
  ["a line appears twice", (s: string) => s.replace("fixed 2: four", "fixed 2: four\nfixed 2: five")],
  ["the correction is far too long", (s: string) => s.replace("fixed 2: four", `fixed 2: ${"x".repeat(1_001)}`)],
] as const) {
  test(`a sheet is refused when ${what}`, () => {
    const { fixed, problems } = readSheet(edit(sheetText()), sheetTakes);
    assert.equal(fixed, null);
    assert.ok(problems.length > 0);
  });
}

// ---- Money ----

const start = { type: "stage_start", stage: "hear", words: "human-authored", data_settings_checked: "2026-12-25", fingerprint: "a".repeat(64), clip_sha256s: Array.from({ length: 16 }, () => "b".repeat(64)) } as const;
const newLedger = () => {
  const path = join(tempFolder(), "speech-ledger.jsonl");
  appendSpeechEvent(path, start, 0);
  return path;
};

test("audio is reserved by the started second, with a margin", () => {
  const perSecond = (PRICE_INR_PER_AUDIO_MINUTE * RESERVE_MARGIN * MICRO_INR) / 60;
  assert.equal(audioMicroInr(12), Math.ceil(perSecond * 12 - 1e-6));
  assert.equal(audioMicroInr(11.01), audioMicroInr(12));
  assert.ok(audioMicroInr(1) >= perSecond - 1e-6);
});

test("the 60th attempt is allowed and the 61st is not", () => {
  const path = newLedger();
  for (let i = 0; i < 60; i++) reserveSpeech(path, "hear", { call: "hear", seconds: 1 }, SPEECH_LIMITS, 0);
  assert.throws(() => reserveSpeech(path, "hear", { call: "hear", seconds: 1 }, SPEECH_LIMITS, 0), { limit: "attempts_in_total" });
  assert.equal(summariseSpeech(path).attempts, 60);
});

test("a reservation that would pass the approved amount is refused before it is written", () => {
  const path = newLedger();
  const limits = { attempts: 60, budgetMicroInr: audioMicroInr(12) * 2 };
  for (let i = 0; i < 2; i++) reserveSpeech(path, "hear", { call: "hear", seconds: 12 }, limits, 0);
  const before = readFileSync(path, "utf8");
  assert.throws(() => reserveSpeech(path, "hear", { call: "hear", seconds: 1 }, limits, 0), { limit: "local_budget" });
  assert.equal(readFileSync(path, "utf8"), before);
});

test("a decision is settled from its tokens, once, and audio never is", () => {
  const path = newLedger();
  const heard = reserveSpeech(path, "hear", { call: "hear", seconds: 5 }, SPEECH_LIMITS, 0);
  const decided = reserveSpeech(path, "hear", { call: "decide", body_bytes: 2_000 }, SPEECH_LIMITS, 0);
  settleSpeech(path, "hear", decided, 600, 0);
  assert.equal(summariseSpeech(path).microInr, audioMicroInr(5) + 600 * PRICE_INR_PER_MILLION_INPUT_TOKENS * RESERVE_MARGIN);
  for (const [reservation, why] of [[decided, "twice"], [heard, "audio"]] as const) {
    const copy = join(tempFolder(), "speech-ledger.jsonl");
    writeFileSync(copy, readFileSync(path));
    settleSpeech(copy, "hear", reservation, 600, 0);
    assert.throws(() => summariseSpeech(copy), { name: "LedgerDamaged" }, why);
  }
});

test("a changed or lost speech ledger is not trusted", () => {
  const path = newLedger();
  reserveSpeech(path, "hear", { call: "hear", seconds: 5 }, SPEECH_LIMITS, 0);
  const good = readFileSync(path, "utf8");
  writeFileSync(path, good.replace('"seconds":5', '"seconds":1'));
  assert.doesNotThrow(() => summariseSpeech(path)); // the last line has no successor yet
  appendFileSync(path, "{}\n");
  assert.throws(() => summariseSpeech(path), { name: "LedgerDamaged" });
  rmSync(path);
  writeFileSync(join(path, "..", "speech-hear-20261225120000000.json"), "{}");
  assert.throws(() => summariseSpeech(path), /it is missing/);
  assert.equal(existsSync(path), false);
});

test("a line with a good hash but the wrong number is not trusted", () => {
  const path = newLedger();
  const [first] = readFileSync(path, "utf8").split("\n");
  const prev = createHash("sha256").update(first).digest("hex");
  appendFileSync(path, `${JSON.stringify({ seq: 3, at: "x", type: "stage_end", stage: "hear", status: "complete", prev })}\n`);
  assert.throws(() => summariseSpeech(path), /line 2 was changed, moved or follows a missing line/);
});

// ---- Gate ----

const NOW = Date.parse("2026-12-25T06:00:00Z");
const GOOD = { SARVAM_API_KEY: KEY, APPROVED_SPEECH_BUDGET_INR: "5", SPEECH_WORDS: "human-authored", SPEECH_DATA_SETTINGS_CHECKED: "2026-12-25" };
test("the speech gate opens only when everything is stated", () => {
  const { approval, problems } = checkSpeech("hear", GOOD, NOW);
  assert.deepEqual(problems, []);
  assert.deepEqual(approval?.limits, { attempts: 60, budgetMicroInr: 5 * MICRO_INR });
});
for (const [what, stage, change] of [
  ["no stage", undefined, {}],
  ["an unknown stage", "both", {}],
  ["no key", "hear", { SARVAM_API_KEY: undefined }],
  ["a key with a space", "hear", { SARVAM_API_KEY: "a b" }],
  ["no speech budget", "hear", { APPROVED_SPEECH_BUDGET_INR: undefined }],
  ["only the belief test's budget", "hear", { APPROVED_SPEECH_BUDGET_INR: undefined, APPROVED_BUDGET_INR: "5" }],
  ["a budget above ₹5", "hear", { APPROVED_SPEECH_BUDGET_INR: "5.01" }],
  ["a budget of zero", "hear", { APPROVED_SPEECH_BUDGET_INR: "0" }],
  ["a budget in another notation", "hear", { APPROVED_SPEECH_BUDGET_INR: "5e0" }],
  ["no word on whose words", "hear", { SPEECH_WORDS: undefined }],
  ["an unknown source of words", "hear", { SPEECH_WORDS: "toString" }],
  ["data settings not checked", "hear", { SPEECH_DATA_SETTINGS_CHECKED: undefined }],
  ["a yes instead of a date", "hear", { SPEECH_DATA_SETTINGS_CHECKED: "yes" }],
  ["a date in the future", "hear", { SPEECH_DATA_SETTINGS_CHECKED: "2026-12-26" }],
  ["a date that does not exist", "hear", { SPEECH_DATA_SETTINGS_CHECKED: "2026-02-30" }],
] as const) {
  test(`the speech gate stays shut: ${what}`, () => {
    const { approval, problems } = checkSpeech(stage, { ...GOOD, ...change }, NOW);
    assert.equal(approval, null);
    assert.equal(problems.length, 1);
    assert.ok(!problems.join().includes(KEY));
  });
}
