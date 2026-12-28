// Dot's three counterexamples from the review of Work Order 2, and their neighbours.
import assert from "node:assert/strict";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { summaryOf } from "../src/core/debrief.ts";
import { finish, newRound, offerLine, takeBack, takeFailure, takeReading } from "../src/core/round.ts";
import type { Round } from "../src/core/round.ts";
import { MAX_BODY_BYTES } from "../src/settings.ts";
import { reserveSpeech, SPEECH_LIMITS, startStage, summariseSpeech } from "../src/speech/ledger.ts";
import { clipSlots } from "../src/speech/plan.ts";
import { requestFor } from "../src/speech/run.ts";
import { sha256 } from "../src/speech/store.ts";
import { cleanClip } from "../src/speech/wav.ts";
import { candidates, card, deck, ok, optionIds, readJson, reply, respond, tempFolder } from "./helpers.ts";
import { CORRECTED, HEAR, hearWell, speechProject, startSpeech, wav } from "./speech-helpers.ts";
import type { Hear, SpeechProject } from "./speech-helpers.ts";

const receiptOf = (project: SpeechProject) => readJson(project.receipts().at(-1)!);
const ledgerOf = (project: SpeechProject) => readFileSync(project.paths.ledger, "utf8");
const events = (project: SpeechProject) => ledgerOf(project).trim().split("\n").map((line) => JSON.parse(line));
const clip = (project: SpeechProject, name: string) => join(project.paths.clips, `${name}.wav`);

// ---- 1. One ledger, one set of recordings ----

const CHANGES: [string, (p: SpeechProject) => void, RegExp][] = [
  ["one clip is recorded again", (p) => writeFileSync(clip(p, "queue.en.2"), wav({ tag: 16, peak: 9_000 })), /recordings/],
  ["two clips swap names", (p) => {
    renameSync(clip(p, "queue.en.1"), clip(p, "spare"));
    renameSync(clip(p, "queue.en.2"), clip(p, "queue.en.1"));
    renameSync(clip(p, "spare"), clip(p, "queue.en.2"));
  }, /recordings/],
  ["a description changes", (p) => {
    const cards = readJson(p.paths.deck);
    cards[0].listener_description += " And more.";
    writeFileSync(p.paths.deck, JSON.stringify(cards));
  }, /settings/],
  ["a forbidden word changes", (p) => {
    const cards = readJson(p.paths.deck);
    cards.find((c: { id: string }) => c.id === "queue").forbidden[0] = "counter";
    writeFileSync(p.paths.deck, JSON.stringify(cards));
  }, /settings/],
  ["the words are declared differently", (p) => void (p.env.SPEECH_WORDS = "human-authored"), /ai-assisted-development/],
];
for (const [what, change, reason] of CHANGES) {
  for (const [stage, argv] of [["hear", HEAR], ["corrected", CORRECTED]] as const) {
    test(`after a complete run, stage ${stage} is refused when ${what}`, async () => {
      const project = speechProject();
      await startSpeech(project, HEAR);
      const before = ledgerOf(project);
      change(project);
      project.output.length = 0;
      const { calls, exitCode } = await startSpeech(project, argv);
      assert.deepEqual([calls.length, exitCode], [0, 2]);
      assert.equal(project.output[0], "Refused. Nothing was sent.");
      assert.match(project.output.join("\n"), reason);
      assert.equal(ledgerOf(project), before);
      assert.equal(project.receipts().length, 1);
    });
  }
}

test("a run that stopped part-way goes on only with the same recordings", async () => {
  const project = speechProject();
  const { calls } = await startSpeech(project, HEAR, hearWell, undefined, { shouldStop: () => events(project).length > 6 });
  assert.ok(calls.length > 0 && calls.length < 10);
  const original = readFileSync(clip(project, "queue.en.2"));
  writeFileSync(clip(project, "queue.en.2"), wav({ tag: 16, peak: 9_000 })); // not even sent yet
  assert.equal((await startSpeech(project, HEAR)).calls.length, 0);
  writeFileSync(clip(project, "queue.en.2"), original);
  const rest = await startSpeech(project, HEAR);
  assert.deepEqual([rest.exitCode, rest.calls.length], [0, 36 - calls.length]);
});

test("the ledger names the recordings, settings and words before the first reservation", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  const [first, second] = events(project);
  assert.deepEqual([first.type, second.type], ["stage_start", "reserve"]);
  assert.deepEqual(first.clip_sha256s, clipSlots().map(({ name }) => sha256(cleanClip(readFileSync(clip(project, name))).audio)));
  assert.equal(new Set(first.clip_sha256s).size, 16);
  assert.match(first.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(first.words, "ai-assisted-development");
  const receipt = receiptOf(project);
  assert.deepEqual([receipt.clip_sha256s, receipt.fingerprint, receipt.words], [first.clip_sha256s, first.fingerprint, first.words]);
});

test("the refusal names the changed recordings, and only those", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  writeFileSync(clip(project, "recursion.en.1"), wav({ tag: 11, peak: 9_000 }));
  project.output.length = 0;
  await startSpeech(project, HEAR);
  assert.deepEqual(clipSlots().map(({ name }) => name).filter((name) => project.output.join("\n").includes(name)), ["recursion.en.1"]);
});

test("before anything was sent, a recording may still be replaced", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR, hearWell, undefined, { shouldStop: () => true });
  assert.equal(summariseSpeech(project.paths.ledger).attempts, 0);
  writeFileSync(clip(project, "queue.en.2"), wav({ tag: 16, peak: 9_000 }));
  const { exitCode, calls } = await startSpeech(project, HEAR);
  assert.deepEqual([exitCode, calls.length], [0, 36]);
});

test("a change of mind about the key points between two stages stops nothing", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  writeFileSync(project.paths.deck, JSON.stringify(deck.map((c) => ({ ...c, key_points_approved: !c.key_points_approved }))));
  assert.equal((await startSpeech(project, CORRECTED)).exitCode, 0);
});

test("the ledger itself refuses a changed set, and is not harmed by it", () => {
  const path = join(tempFolder(), "speech-ledger.jsonl");
  const hashes = (last: string) => [...Array.from({ length: 15 }, () => "b".repeat(64)), last.repeat(64)];
  const identity = { words: "human-authored", data_settings_checked: "2026-12-25", fingerprint: "a".repeat(64), clip_sha256s: hashes("b") } as const;
  startStage(path, "hear", { ...identity, clip_sha256s: hashes("c") }, 0); // nothing sent under this one
  startStage(path, "hear", identity as never, 0);
  reserveSpeech(path, "hear", { call: "hear", seconds: 2 }, SPEECH_LIMITS, 0);
  const before = readFileSync(path, "utf8");
  for (const other of [{ clip_sha256s: hashes("c") }, { clip_sha256s: hashes("b").slice(1) }, { fingerprint: "c".repeat(64) }, { words: "ai-assisted-development" }]) {
    assert.throws(() => startStage(path, "corrected", { ...identity, ...other } as never, 0));
    assert.equal(readFileSync(path, "utf8"), before);
  }
  startStage(path, "corrected", { ...identity, data_settings_checked: "2026-12-26" } as never, 0); // checked again: fine
  assert.equal(summariseSpeech(path).attempts, 1);
  // Someone writes the line past that check, with a correct hash.
  const lines = before.trim().split("\n");
  const forged = { seq: lines.length + 1, at: "x", type: "stage_start", stage: "hear", ...identity, clip_sha256s: hashes("c"), prev: sha256(lines.at(-1)!) };
  writeFileSync(path, `${before}${JSON.stringify(forged)}\n`);
  assert.throws(() => summariseSpeech(path), /mixes in other recordings/);
});

test("a ledger that does not say which recordings it is for is not trusted", () => {
  const start = { seq: 1, at: "x", type: "stage_start", stage: "hear", words: "human-authored", data_settings_checked: "2026-12-25", fingerprint: "a".repeat(64), prev: "0".repeat(64) };
  for (const clip_sha256s of [undefined, "b".repeat(64), [], Array(15).fill("b".repeat(64)), Array(16).fill("b")]) {
    const path = join(tempFolder(), "speech-ledger.jsonl");
    writeFileSync(path, `${JSON.stringify({ ...start, clip_sha256s })}\n`);
    assert.throws(() => summariseSpeech(path), /does not say what the stage was made of/);
  }
});

for (const [stage, argv] of [["hear", HEAR], ["corrected", CORRECTED]] as const) {
  test(`stage ${stage} is refused cleanly when the ledger is damaged`, async () => {
    const project = speechProject();
    await startSpeech(project, HEAR);
    writeFileSync(project.paths.ledger, ledgerOf(project).replace('"seconds":2', '"seconds":1'));
    project.output.length = 0;
    const { calls, exitCode } = await startSpeech(project, argv);
    assert.deepEqual([calls.length, exitCode, project.receipts().length], [0, 2, 1]);
    assert.match(project.output.join("\n"), /Refused\. Nothing was sent\.\n.*The ledger cannot be trusted/);
  });
}

test("a new title inside a file is not a new recording", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  writeFileSync(clip(project, "overfitting.ta-en.1"), wav({ tag: 1, title: "renamed later" }));
  const { exitCode, calls } = await startSpeech(project, HEAR);
  assert.deepEqual([exitCode, calls.length], [0, 0]);
});

test("the dry run warns that changed recordings would be refused", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  project.output.length = 0;
  await startSpeech(project, []);
  assert.doesNotMatch(project.output.join("\n"), /will refuse/);
  writeFileSync(clip(project, "queue.en.2"), wav({ tag: 16, peak: 9_000 }));
  assert.equal((await startSpeech(project, [])).exitCode, 1);
  assert.match(project.output.join("\n"), /recordings.*\n.*Live mode will refuse/);
});

// ---- 2. Transcripts too long for her ----

const LONG = Array.from({ length: 120 }, (_, i) => `vvk${i}`).join(" "); // valid, and four lines on its own
const long = (concept: string, language: string, text = LONG): Hear => (call, n) =>
  call.slot.concept === concept && call.slot.language === language ? respond(200, { transcript: text }) : hearWell(call, n);
type Row = { concept: string; mode: string; as_heard: Record<string, unknown>; after_correction: Record<string, unknown> | null };
const row = (project: SpeechProject, concept: string, mode: string): Row => receiptOf(project).results.takes.find((t: Row) => t.concept === concept && t.mode === mode);

test("long transcripts are explicit misses, and the stage still ends with a receipt", async () => {
  const project = speechProject();
  const { exitCode, hears, decides } = await startSpeech(project, HEAR, long("queue", "en"));
  assert.deepEqual([exitCode, hears.length, decides.length], [0, 24, 11]);
  const receipt = receiptOf(project);
  assert.equal(receipt.status, "complete");
  const { as_heard } = row(project, "queue", "transcribe");
  assert.deepEqual([as_heard.outcome, as_heard.right_first, as_heard.top, as_heard.probabilities, as_heard.lines], ["too_long", false, null, null, 8]);
  assert.deepEqual(receipt.results.as_heard.english_transcribe, { right_first: 3, right_and_locked: 3, too_long: 1, unknown: 0, of: 4 });
  assert.match(project.output.join("\n"), /3 of 4 right first.*1 too long for her/);
  assert.equal(events(project).at(-1).type, "stage_end");
  assert.equal(summariseSpeech(project.paths.ledger).attempts, 35);
});

test("the very case that crashed: every transcript is long", async () => {
  const project = speechProject();
  const { exitCode, calls } = await startSpeech(project, HEAR, () => respond(200, { transcript: LONG }));
  assert.deepEqual([exitCode, calls.length], [0, 24]);
  const { status, results } = receiptOf(project);
  assert.equal(status, "complete");
  assert.deepEqual(results.verdict, { english: "failed", tamil_english_better_mode: "failed" }); // misses, not unknowns
  assert.equal(events(project).at(-1).type, "stage_end");
  assert.ok(existsSync(project.paths.sheet));
});

test("a long transcript is kept whole and never sent in part", async () => {
  const project = speechProject();
  const { decides } = await startSpeech(project, HEAR, long("queue", "en"));
  assert.equal(decides.some((call) => call.lines.join(" ").includes("vvk0 ")), false);
  assert.ok(readFileSync(project.paths.sheet, "utf8").includes(`heard 1: ${LONG}\nfixed 1: ${LONG}\n`));
  assert.equal(JSON.stringify(receiptOf(project)).includes("vvk"), false);
});

test("even a runaway transcript is a miss, is paid for once and blocks nothing", async () => {
  const project = speechProject();
  const runaway = "vvk ".repeat(1_500).trim(); // about 6,000 characters
  const first = await startSpeech(project, HEAR, long("queue", "en", runaway));
  assert.deepEqual([first.exitCode, first.calls.length], [0, 35]);
  assert.equal(row(project, "queue", "transcribe").as_heard.outcome, "too_long");
  assert.equal((await startSpeech(project, HEAR, long("queue", "en", runaway))).calls.length, 0);
  assert.equal((await startSpeech(project, CORRECTED)).exitCode, 0);
});

test("exactly five lines are still sent", async () => {
  const project = speechProject();
  const line = (n: number) => `${n}`.repeat(200);
  const hear: Hear = (call, n) =>
    call.slot.concept === "queue" && call.slot.language === "en"
      ? respond(200, { transcript: call.slot.number === 1 ? [1, 2, 3].map(line).join(" ") : [4, 5].map(line).join(" ") })
      : hearWell(call, n);
  const { decides } = await startSpeech(project, HEAR, hear, () => ok(reply("queue", 0.9)));
  assert.equal(decides.length, 12);
  assert.deepEqual(decides.at(-1)!.lines, [1, 2, 3, 4, 5].map(line));
});

test("correcting a long transcript gives it a first score and leaves the miss as it was", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR, long("queue", "en"));
  const sheet = readFileSync(project.paths.sheet, "utf8");
  writeFileSync(project.paths.sheet, sheet.replaceAll(`fixed 1: ${LONG}`, "fixed 1: zqx transcribe 14 vvk").replaceAll(`fixed 2: ${LONG}`, "fixed 2: zqx transcribe 15 vvk"));
  const { calls, exitCode } = await startSpeech(project, CORRECTED);
  assert.deepEqual([exitCode, calls.length], [0, 1]);
  const { as_heard, after_correction } = row(project, "queue", "transcribe");
  assert.deepEqual([as_heard.outcome, after_correction!.outcome], ["too_long", "right_locked"]);
});

test("a correction that is too long is a miss too, and the review says so first", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  const sheet = readFileSync(project.paths.sheet, "utf8");
  writeFileSync(project.paths.sheet, sheet.replace("fixed 1: zqx transcribe 14 vvk", `fixed 1: ${LONG}`).replace("fixed 2: zqx transcribe 15 vvk", `fixed 2: ${LONG}`));
  project.output.length = 0;
  assert.equal((await startSpeech(project, ["--review"])).exitCode, 0);
  assert.match(project.output.join("\n"), /queue \| en \| transcribe: too long for her, would count as a miss/);
  const { calls, exitCode } = await startSpeech(project, CORRECTED);
  assert.deepEqual([exitCode, calls.length], [0, 0]);
  assert.equal(row(project, "queue", "transcribe").after_correction!.outcome, "too_long");
});

test("a request over the size limit is too long as well", () => {
  const lines = Array.from({ length: 5 }, () => "\ud800".repeat(200)); // six bytes each once written out
  const worst = requestFor(lines, candidates);
  assert.ok(worst !== null && Buffer.byteLength(worst) <= MAX_BODY_BYTES); // cannot happen with today's deck
  const wordy = candidates.map((c) => ({ ...c, listener_description: c.listener_description.padEnd(140, " x") }));
  assert.equal(requestFor(lines, wordy), null);
});

test("saved results that cannot be used still end in a receipt", async () => {
  const project = speechProject();
  await startSpeech(project, HEAR);
  const store = readJson(project.paths.store);
  store.decided[0].probabilities = null;
  writeFileSync(project.paths.store, JSON.stringify(store));
  const { exitCode, calls } = await startSpeech(project, HEAR);
  assert.deepEqual([exitCode, calls.length, project.receipts().length], [1, 0, 2]);
  const receipt = receiptOf(project);
  assert.deepEqual([receipt.status, receipt.stopped_because, receipt.results], ["incomplete", "the results could not be worked out", null]);
});

test("an unexpected fault still ends in a receipt and a closed ledger", async () => {
  const project = speechProject();
  let fail = false;
  const { exitCode } = await startSpeech(project, HEAR, hearWell, undefined, {
    shouldStop: () => {
      if (fail) throw new Error("zqx something odd");
      return void (fail = true) as unknown as boolean;
    },
  });
  assert.equal(exitCode, 1);
  const receipt = receiptOf(project);
  assert.deepEqual([receipt.status, receipt.stopped_because], ["incomplete", "internal error"]);
  assert.equal(events(project).at(-1).type, "stage_end");
  assert.equal(JSON.stringify(receipt).includes("zqx"), false);
});

// ---- 3. A clue she never answered ----

const nameOf = (id: string) => deck.find((c) => c.id === id)?.name_en ?? "not enough yet";
const DP = card("dynamic_programming");
const sure = (id: string, p: number) => Object.fromEntries(optionIds.map((o) => [o, o === id ? p : (1 - p) / (optionIds.length - 1)]));
const send = (round: Round, text: string) => offerLine(round, { text, origin: "typed" }).round;
const heard = (id: string, p: number) => {
  const round = send(newRound(DP, deck), "one clue");
  return takeReading(round, round.turn, sure(id, p));
};
const unanswered = (round: Round) => {
  const waiting = send(round, "a clue without an answer");
  return takeFailure(waiting, waiting.turn, "timeout");
};

test("a right guess before an unanswered clue is not where she ended", () => {
  for (const round of [unanswered(heard(DP.id, 0.976)), send(heard(DP.id, 0.976), "still waiting")]) {
    const text = summaryOf(finish(round), nameOf);
    assert.equal(text, "Her last successful guess was your card, Dynamic programming. She never answered the clue you gave after that, so we can't say where she ended.");
  }
});
for (const [what, round, expected] of [
  ["a wrong guess", heard("recursion", 0.9), /^Her last successful guess was Recursion, and your card was Dynamic programming\. She never answered/],
  ["doubt", heard("recursion", 0.5), /^In her last answer she was unsure, and your card was Dynamic programming\. She never answered/],
  ["nothing", newRound(DP, deck), /^She never answered your clue, so there is no guess to look back at\. Your card was Dynamic programming\.$/],
] as [string, Round, RegExp][]) {
  test(`an unanswered clue after ${what} is disclosed`, () => {
    const text = summaryOf(finish(unanswered(round)), nameOf);
    assert.match(text, expected);
    assert.doesNotMatch(text, /ended (on|unsure)/);
  });
}
test("taking the clue back, or getting an answer after all, removes the note", () => {
  const failed = unanswered(heard(DP.id, 0.976));
  assert.equal(summaryOf(finish(takeBack(failed)), nameOf), "Yes. She ended on the right card, Dynamic programming.");
  const answered = send(heard(DP.id, 0.976), "a clue");
  assert.equal(summaryOf(finish(takeReading(answered, answered.turn, sure(DP.id, 0.98))), nameOf), "Yes. She ended on the right card, Dynamic programming.");
});
test("a struck line is not an unanswered clue", () => {
  assert.equal(summaryOf(finish(send(heard(DP.id, 0.976), "we store it")), nameOf), "Yes. She ended on the right card, Dynamic programming.");
});
