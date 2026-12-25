import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildBeliefRequest } from "../src/sarvam/prism.ts";
import { SPEECH_CONCEPTS } from "../src/settings.ts";
import { summariseSpeech } from "../src/speech/ledger.ts";
import { hearJobs, takes } from "../src/speech/plan.ts";
import { candidates, deck, failure, KEY, ok, readJson, reply, respond } from "./helpers.ts";
import { CORRECTED, decideWell, HEAR, hearWell, speechProject, spoken, startSpeech } from "./speech-helpers.ts";
import type { Decide, Hear, SpeechProject } from "./speech-helpers.ts";

const receiptOf = (project: SpeechProject) => readJson(project.receipts().at(-1)!);
const edit = (project: SpeechProject, from: string, to: string) => {
  const text = readFileSync(project.paths.sheet, "utf8");
  assert.equal(text.split(from).length, 2);
  writeFileSync(project.paths.sheet, text.replace(from, to));
};

test("stage hear sends 24 clips and 12 takes, in the planned order", async () => {
  const project = speechProject();
  const { exitCode, calls, hears, decides } = await startSpeech(project, HEAR);
  assert.equal(exitCode, 0);
  assert.equal(calls.length, 36);
  assert.deepEqual(hears.map((c) => [c.slot.name, c.mode]), hearJobs().map((j) => [j.slot.name, j.mode]));
  assert.equal(decides.length, 12);
  decides.forEach((c) => assert.equal(c.body, buildBeliefRequest(c.lines, candidates)));
  assert.deepEqual(decides[0].lines, hears.slice(0, 4).filter((c) => c.mode === "codemix").map((c) => spoken(c.slot, "codemix")));
});

test("codemix and translate get identical bytes of the same clip", async () => {
  const { hears } = await startSpeech(speechProject(), HEAR);
  const pairs = hears.filter((c) => c.mode === "codemix").map((c) => [c, hears.find((o) => o.mode === "translate" && o.slot.name === c.slot.name)!]);
  assert.equal(pairs.length, 8);
  for (const [a, b] of pairs) assert.deepEqual(a.bytes, b.bytes);
});

test("nothing sent to Saaras says which concept it is about", async () => {
  const { hears } = await startSpeech(speechProject(), HEAR);
  const words = deck.flatMap((c) => [c.id, c.name_en, ...c.variants]).map((w) => w.toLowerCase());
  for (const call of hears) {
    assert.deepEqual(call.fields.map(([name]) => name), ["model", "mode", "language_code"]);
    assert.equal(call.fileName, "clip.wav");
    const { "api-subscription-key": key, ...otherHeaders } = call.headers;
    assert.equal(key, KEY);
    const sent = [call.url, JSON.stringify(call.fields), JSON.stringify(otherHeaders), call.bytes.toString("latin1")].join("\n").toLowerCase();
    for (const word of words) assert.equal(sent.includes(word), false, word);
  }
});

test("no transcript, key or request text reaches the receipt, the ledger or the screen", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  edit(project, `fixed 1: ${spoken({ concept: "queue", language: "en", number: 1, name: "queue.en.1" }, "transcribe")}`, "fixed 1: zqx transcribe 14 corrected");
  await startSpeech(project, CORRECTED);
  const written = [...project.receipts(), project.paths.ledger].map((p) => readFileSync(p, "utf8")).join("\n") + project.output.join("\n");
  for (const secret of ["zqx", "vvk", KEY, "heard_so_far"]) assert.equal(written.includes(secret), false, secret);
  assert.ok(readFileSync(project.paths.sheet, "utf8").includes("zqx"));
  assert.equal(receiptOf(project).source, "fake");
});

test("the receipt keeps hearing time and deciding time apart", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  const { results, this_stage } = receiptOf(project);
  assert.deepEqual(results.hearing_ms.codemix, { count: 8, p50: 300, slowest: 300 });
  assert.deepEqual(results.deciding_ms, { count: 12, p50: 100, slowest: 100 });
  assert.equal(results.slow, false);
  assert.equal(this_stage.attempts, 36);
  assert.deepEqual(results.verdict, { english: "passed", tamil_english_better_mode: "passed" });
  assert.equal(results.after_correction.english_transcribe, null);
});

test("only corrected transcripts are sent again", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  const unchanged = await startSpeech(project, CORRECTED);
  assert.equal(unchanged.calls.length, 0);
  assert.equal(receiptOf(project).results.clips_corrected, 0);

  edit(project, "fixed 1: zqx codemix 0 vvk", "fixed 1: zqx codemix 4 vvk"); // she now hears another concept
  const { calls, hears, decides, exitCode } = await startSpeech(project, CORRECTED);
  assert.deepEqual([exitCode, calls.length, hears.length], [0, 1, 0]);
  assert.deepEqual(decides[0].lines, ["zqx codemix 4 vvk", "zqx codemix 1 vvk"]);
  const { results } = receiptOf(project);
  assert.equal(results.clips_corrected, 1);
  assert.equal(results.takes_where_correction_changed_the_top, 1);
  assert.equal(results.as_heard.tamil_english_codemix.right_first, 4); // raw results stay as they were
  assert.equal(results.after_correction.tamil_english_codemix.right_first, 3);
});

test("the review shows heard and fixed text side by side and sends nothing", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  edit(project, "fixed 2: zqx translate 1 vvk", "fixed 2: better words");
  project.output.length = 0;
  const { exitCode, calls } = await startSpeech(project, ["--review"]);
  assert.deepEqual([exitCode, calls.length], [0, 0]);
  const at = project.output.indexOf("  heard 2: zqx translate 1 vvk");
  assert.equal(project.output[at + 1], "  fixed 2: better words");
  assert.ok(project.output.some((line) => line.includes("Transcripts corrected: 1 of 12")));
});

test("a sheet with corrections in it is never overwritten", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  edit(project, "fixed 2: zqx translate 1 vvk", "fixed 2: better words");
  const before = readFileSync(project.paths.sheet, "utf8");
  await startSpeech(project, HEAR);
  assert.equal(readFileSync(project.paths.sheet, "utf8"), before);
});

test("running a stage again pays only for what is missing", async () => {
  const project = speechProject();
  const flaky: Hear = (call, n) => (call.slot.name === "queue.en.2" ? failure(500) : hearWell(call, n));
  const first = await startSpeech(project, HEAR, flaky);
  assert.equal(first.exitCode, 1);
  assert.equal(first.decides.length, 11); // the take with a missing clip is not decided on half its words
  assert.equal(receiptOf(project).results.takes.at(-1).as_heard.outcome, "not_heard");
  assert.equal(existsSync(project.paths.sheet), false);
  const second = await startSpeech(project, HEAR);
  assert.deepEqual(second.calls.map((c) => c.kind), ["hear", "decide"]);
  assert.equal(second.exitCode, 0);
  assert.equal(summariseSpeech(project.paths.ledger).attempts, 37); // 24 and 11, then 1 and 1
});

test("every transcript is saved before the next clip is sent", async () => {
  const project = speechProject();
  const saved: number[] = [];
  await startSpeech(project, HEAR, (call, n) => {
    saved.push(existsSync(project.paths.store) ? readJson(project.paths.store).heard.length : 0);
    return hearWell(call, n);
  });
  assert.deepEqual(saved, Array.from({ length: 24 }, (_, i) => i));
});

test("the approved amount stops the stage part-way", async () => {
  const project = speechProject();
  project.env.APPROVED_SPEECH_BUDGET_INR = "0.05"; // two clips of 2 s cost ₹0.0409
  const { calls, exitCode } = await startSpeech(project, HEAR);
  assert.deepEqual([calls.length, exitCode], [2, 1]);
  assert.equal(receiptOf(project).stopped_because, "limit: local_budget");
});

test("the 60-attempt cap covers every stage and every retry together", async () => {
  const project = speechProject();
  const { calls } = await startSpeech(project, HEAR, (call, n) => (n % 2 ? failure(503) : hearWell(call, n)), (call, n) => (n % 2 ? failure(503) : decideWell(call, n)));
  assert.equal(calls.length, 60);
  assert.equal(receiptOf(project).stopped_because, "limit: attempts_in_total");
  assert.equal((await startSpeech(project, HEAR)).calls.length, 0);
});

for (const [what, answer, stops] of [
  ["402 no credit", () => failure(402, "insufficient_quota_error"), 1],
  ["403 wrong key", () => failure(403, "invalid_api_key_error"), 1],
  ["429 seat budget", () => failure(429, "seat_budget_exhausted_error"), 1],
  ["replies with no transcript", () => respond(200, { request_id: "x" }), 3],
  ["replies that are not JSON", () => respond(200, "<html>"), 3],
  ["a broken connection", () => Promise.reject(new TypeError(`fetch failed ${KEY}`)), 3],
] as [string, Hear, number][]) {
  test(`stage hear gives up after ${stops}: ${what}`, async () => {
    const project = speechProject();
    const { calls, exitCode } = await startSpeech(project, HEAR, answer);
    assert.deepEqual([calls.length, exitCode], [stops, 1]);
    const receipt = receiptOf(project);
    assert.equal(receipt.status, "incomplete");
    assert.notEqual(receipt.results.verdict.english, "passed");
    assert.equal(receipt.results.verdict.english, "not decided");
    assert.equal((JSON.stringify(receipt) + project.output.join()).includes(KEY), false);
  });
}

test("a hearing that never ends is a timeout", async () => {
  const project = speechProject();
  const { calls } = await startSpeech(project, HEAR, () => new Promise<Response>(() => {}), decideWell, { timeoutMs: 20 });
  assert.equal(calls.length, 3);
  assert.equal(receiptOf(project).this_stage.calls[0].error.kind, "timeout");
});

const wrongFor = (language: string, count: number): Decide => (call, n) => {
  const index = Number(/^zqx (\w+) (\d+)/.exec(call.lines[0])![2]);
  const isLanguage = index % 4 < 2 === (language === "ta-en");
  return isLanguage && Math.floor(index / 4) < count ? ok(reply("stack", 0.9)) : decideWell(call, n);
};
for (const [language, wrong, english, tamil] of [
  ["en", 1, "passed", "passed"],
  ["en", 2, "failed", "passed"],
  ["ta-en", 1, "passed", "passed"],
  ["ta-en", 2, "passed", "failed"],
] as const) {
  test(`${4 - wrong} of 4 right in ${language}: English ${english}, Tamil-English ${tamil}`, async () => {
    const project = speechProject();
    await startSpeech(project, HEAR, hearWell, wrongFor(language, wrong));
    assert.deepEqual(receiptOf(project).results.verdict, { english, tamil_english_better_mode: tamil });
  });
}

test("the better Tamil-English mode counts, and each mode is still shown", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR, hearWell, (call, n) => (call.lines[0].includes("translate") ? ok(reply("stack", 0.9)) : decideWell(call, n)));
  const { results } = receiptOf(project);
  assert.equal(results.verdict.tamil_english_better_mode, "passed");
  assert.deepEqual([results.as_heard.tamil_english_codemix.right_first, results.as_heard.tamil_english_translate.right_first], [4, 0]);
});

test("silence is a miss, and the name of the card is never sent on", async () => {
  const project = speechProject();
  const hear: Hear = (call, n) => {
    if (call.slot.language !== "en") return hearWell(call, n);
    return respond(200, { transcript: call.slot.concept === "queue" ? "" : call.slot.number === 1 ? `This is ${call.slot.concept}` : spoken(call.slot, "transcribe") });
  };
  const { decides } = await startSpeech(project, HEAR, hear);
  assert.equal(decides.length, 11);
  const names = new RegExp(SPEECH_CONCEPTS.join("|"), "i");
  for (const call of decides) assert.equal(names.test(call.lines.join(" ")), false);
  const rows = receiptOf(project).results.takes.filter((t: { language: string }) => t.language === "en");
  assert.deepEqual(rows.map((r: { as_heard: { dropped_clips: number; silent_clips: number; outcome: string } }) => [r.as_heard.dropped_clips, r.as_heard.silent_clips, r.as_heard.outcome]), [[1, 0, "right_locked"], [1, 0, "right_locked"], [1, 0, "right_locked"], [0, 2, "nothing_to_send"]]);
  assert.equal(rows[3].as_heard.right_first, false); // a miss, not an unknown
});

test("a reply that used more than was reserved stops everything", async () => {
  const project = speechProject();
  const { decides } = await startSpeech(project, HEAR, hearWell, () => ok(reply("stack", 0.9, { tokens: 500_000 })));
  assert.equal(decides.length, 1);
  assert.equal(receiptOf(project).stopped_because, "measured usage passed its reservation");
  const again = await startSpeech(project, HEAR);
  assert.deepEqual([again.calls.length, again.exitCode], [0, 2]);
});

test("whose words they are cannot change half-way", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  project.env.SPEECH_WORDS = "human-authored";
  const { calls, exitCode } = await startSpeech(project, CORRECTED);
  assert.deepEqual([calls.length, exitCode], [0, 2]);
});

for (const [what, spoil, argv] of [
  ["a clip is missing", (p: SpeechProject) => rmSync(join(p.paths.clips, "queue.en.1.wav")), HEAR],
  ["the sheet does not exist yet", () => {}, CORRECTED],
  ["another run holds the lock", (p: SpeechProject) => {
    mkdirSync(p.paths.receipts, { recursive: true });
    writeFileSync(p.paths.lock, "");
  }, HEAR],
  ["the key is missing", (p: SpeechProject) => void (p.env.SARVAM_API_KEY = undefined), HEAR],
] as [string, (p: SpeechProject) => void, string[]][]) {
  test(`nothing is sent when ${what}`, async () => {
    const project = speechProject();
    spoil(project);
    const { calls, exitCode } = await startSpeech(project, argv);
    assert.deepEqual([calls.length, exitCode], [0, 2]);
    assert.equal(project.receipts().length, 0);
    assert.equal(project.output[0], "Refused. Nothing was sent.");
  });
}

test("without --live nothing is sent, whatever the environment says", async () => {
  const project = speechProject();
  for (const argv of [[], ["--stage", "hear"], ["--live", "--review"], ["--nonsense"]]) {
    assert.equal((await startSpeech(project, argv)).calls.length, 0);
  }
  assert.equal(existsSync(project.paths.ledger), false);
});

test("the plan has a take for every concept, language and mode", () => {
  assert.equal(new Set(takes().map((t) => JSON.stringify(t))).size, 12);
});
