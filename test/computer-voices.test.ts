// The computer-voice check must never use up, unlock or pass for the speech test.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { speechPaths } from "../scripts/speech.ts";
import type { SpeechDependencies } from "../scripts/speech.ts";
import { clipHashes } from "../src/speech/receipt.ts";
import { sha256 } from "../src/speech/store.ts";
import { cleanClip } from "../src/speech/wav.ts";
import { findForbidden, findNames } from "../src/core/guard.ts";
import { looksLikeInstruction } from "../src/core/instructions.ts";
import { isTooLong } from "../src/core/lines.ts";
import { MICRO_INR } from "../src/settings.ts";
import { checkSpeech } from "../src/speech/gate.ts";
import { summariseSpeech } from "../src/speech/ledger.ts";
import { clipSlots } from "../src/speech/plan.ts";
import { readVoiceScript, scriptHash, VOICES } from "../src/speech/voices.ts";
import type { SpeakJob } from "../src/speech/voices.ts";
import { card, deck, KEY, readJson, tempFolder } from "./helpers.ts";
import { CORRECTED, HEAR, speechProject, startSpeech, wav } from "./speech-helpers.ts";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "computer-voices.json");
const COMPUTER = ["--computer-voices"];
const APPROVED = { SARVAM_API_KEY: KEY, APPROVED_VOICE_CHECK_BUDGET_INR: "3", SPEECH_DATA_SETTINGS_CHECKED: "2026-12-25" };
const writeClips = (folder: string, peak = 8_000) => {
  mkdirSync(folder, { recursive: true });
  clipSlots().forEach(({ name }, i) => writeFileSync(join(folder, `${name}.wav`), wav({ tag: i + 1, peak })));
};
const freeze = (mine: ReturnType<typeof speechPaths>) => {
  const clips = new Map(clipSlots().map(({ name }) => [name, cleanClip(readFileSync(join(mine.clips, `${name}.wav`)))]));
  const shas = clipHashes(clips);
  writeFileSync(mine.frozen, JSON.stringify({ script_sha256: scriptHash(readVoiceScript(mine.script)), clip_sha256s: Object.fromEntries(clipSlots().map(({ name }, i) => [name, shas[i]])) }));
};
function both() {
  const project = speechProject();
  const mine = speechPaths(project.root, "computer");
  mkdirSync(dirname(mine.script), { recursive: true });
  copyFileSync(FIXTURE, mine.script);
  writeClips(mine.clips, 7_000);
  freeze(mine);
  Object.assign(project.env, { APPROVED_VOICE_CHECK_BUDGET_INR: "3" });
  const receipt = () => readJson(join(mine.receipts, readdirSync(mine.receipts).filter((f) => f.endsWith(".json")).sort((a, b) => a.slice(-22).localeCompare(b.slice(-22))).at(-1)!));
  return { project, mine, receipt };
}

test("the lines are declared as AI-written and keep the rules of the game", () => {
  const { lines, voices } = readVoiceScript(FIXTURE);
  assert.deepEqual(Object.keys(lines).sort(), clipSlots().map(({ name }) => name).sort());
  assert.equal(readJson(FIXTURE).provenance, "ai-assisted-development");
  assert.deepEqual(voices, { "ta-en": "Microsoft Valluvar", en: "Microsoft Heera" });
  for (const { name, concept } of clipSlots()) {
    assert.deepEqual(findForbidden(lines[name], card(concept)), [], name);
    for (const other of deck) assert.deepEqual(findNames(lines[name], other), [], name);
    assert.equal(looksLikeInstruction(lines[name], deck) || isTooLong(lines[name]), false, name);
  }
});
test("lines without a declared source, or with a clip missing, are not used", () => {
  for (const spoil of [(s: any) => (s.provenance = "human-authored"), (s: any) => delete s.lines["queue.en.2"], (s: any) => delete s.voices.en]) {
    const script = readJson(FIXTURE);
    spoil(script);
    const path = join(tempFolder(), "lines.json");
    writeFileSync(path, JSON.stringify(script));
    assert.throws(() => readVoiceScript(path));
  }
});

const NOW = Date.parse("2026-12-25T06:00:00Z");
test("each approval opens only its own test", () => {
  const computer = checkSpeech("hear", APPROVED, NOW, "computer");
  assert.deepEqual([computer.problems, computer.approval?.limits], [[], { attempts: 60, budgetMicroInr: 3 * MICRO_INR }]);
  assert.equal(checkSpeech("hear", { ...APPROVED, SPEECH_WORDS: "ai-assisted-development" }, NOW).approval, null);
  const human = { ...APPROVED, APPROVED_VOICE_CHECK_BUDGET_INR: undefined, APPROVED_SPEECH_BUDGET_INR: "5", APPROVED_BUDGET_INR: "5" };
  assert.equal(checkSpeech("hear", human, NOW, "computer").approval, null);
  assert.equal(checkSpeech("hear", { ...APPROVED, APPROVED_VOICE_CHECK_BUDGET_INR: "3.01" }, NOW, "computer").approval, null);
  assert.equal(checkSpeech("hear", { ...APPROVED, SPEECH_DATA_SETTINGS_CHECKED: undefined }, NOW, "computer").approval, null);
});
test("computer voices can never be declared as the speaker's own words", () => {
  assert.equal(checkSpeech("hear", { ...APPROVED, SPEECH_WORDS: "human-authored" }, NOW, "computer").approval?.words, "ai-assisted-development");
});

test("the check runs in full and leaves the speech test untouched", async () => {
  const { project, mine } = both();
  const first = await startSpeech(project, [...HEAR, ...COMPUTER]);
  assert.deepEqual([first.exitCode, first.hears.length, first.decides.length], [0, 24, 12]);
  assert.equal(existsSync(project.paths.ledger) || existsSync(project.paths.store) || existsSync(project.paths.sheet), false);
  assert.equal(project.receipts().length, 0);
  assert.equal(summariseSpeech(mine.ledger).attempts, 36);

  // The real speech test still has every attempt, and takes its own recordings.
  const before = readFileSync(mine.ledger, "utf8");
  const second = await startSpeech(project, HEAR);
  assert.deepEqual([second.exitCode, second.calls.length, summariseSpeech(project.paths.ledger).attempts], [0, 36, 36]);
  assert.equal(readFileSync(mine.ledger, "utf8"), before);
  assert.notDeepEqual(second.hears[0].bytes, first.hears[0].bytes);
});

test("its receipt gives counts, says nobody spoke and has no verdict", async () => {
  const { project, receipt } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  const got = receipt();
  assert.deepEqual([got.test, got.voices, got.words, got.results.verdict, got.results.pass_mark], ["computer-voice check", "computer", "ai-assisted-development", null, "none, because nobody spoke"]);
  assert.match(got.voices_note, /Nobody spoke them.*cannot pass the speech test/);
  assert.equal(got.results.as_heard.english_transcribe.right_first, 4);
  const screen = project.output.join("\n");
  assert.match(screen, /Computer-voice check, stage "hear" started/);
  assert.match(screen, /cannot pass the speech test/);
  assert.doesNotMatch(screen, /: passed|English: |better mode/);

  await startSpeech(project, HEAR);
  const human = readJson(project.receipts().at(-1)!);
  assert.deepEqual([human.test, human.voices, human.results.verdict.english], ["speech", "human", "passed"]);
});

test("nothing tells Saaras that the voice is a computer's", async () => {
  const { project } = both();
  const { hears } = await startSpeech(project, [...HEAR, ...COMPUTER]);
  for (const call of hears) {
    assert.deepEqual([call.fields.map(([name]) => name), call.fileName], [["model", "mode", "language_code"], "clip.wav"]);
  }
});

test("a ledger moved from one test to the other is refused", async () => {
  const { project, mine } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  writeClips(project.paths.clips, 7_000); // the very same sound
  copyFileSync(mine.ledger, project.paths.ledger);
  project.output.length = 0;
  const { calls, exitCode } = await startSpeech(project, HEAR);
  assert.deepEqual([calls.length, exitCode], [0, 2]);
  assert.match(project.output.join("\n"), /settings or the deck changed/);
});

test("the ₹3 limit stops the check", async () => {
  const { project, receipt } = both();
  project.env.APPROVED_VOICE_CHECK_BUDGET_INR = "0.05";
  const { calls, exitCode } = await startSpeech(project, [...HEAR, ...COMPUTER]);
  assert.deepEqual([calls.length, exitCode, receipt().stopped_because], [2, 1, "limit: local_budget"]);
});

test("only one test runs at a time", async () => {
  const { project, mine } = both();
  mkdirSync(dirname(mine.lock), { recursive: true });
  writeFileSync(mine.lock, "");
  assert.equal(mine.lock, project.paths.lock);
  assert.deepEqual([(await startSpeech(project, [...HEAR, ...COMPUTER])).calls.length], [0]);
});

test("the review shows what was read beside what was heard, and corrections still work", async () => {
  const { project, mine } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  project.output.length = 0;
  assert.equal((await startSpeech(project, ["--review", ...COMPUTER])).exitCode, 0);
  const { lines } = readVoiceScript(mine.script);
  const at = project.output.indexOf(`  read  2: ${lines["queue.en.2"]}`);
  assert.equal(project.output[at + 1], "  heard 2: zqx transcribe 15 vvk");
  writeFileSync(mine.sheet, readFileSync(mine.sheet, "utf8").replace("fixed 2: zqx transcribe 15 vvk", `fixed 2: ${lines["queue.en.2"]}`));
  assert.deepEqual([(await startSpeech(project, [...CORRECTED, ...COMPUTER])).decides.length], [1]);
});

// ---- Frozen before anything is sent ----

const reword = (path: string) => {
  const script = readJson(path);
  script.lines["queue.en.2"] += " Always.";
  writeFileSync(path, JSON.stringify(script));
};
test("the committed freeze is the committed script, with a sound for every clip", () => {
  const frozen = readJson(join(dirname(FIXTURE), "computer-voices.frozen.json"));
  assert.equal(frozen.script_sha256, scriptHash(readVoiceScript(FIXTURE)));
  assert.deepEqual(Object.keys(frozen.clip_sha256s), clipSlots().map(({ name }) => name));
  assert.equal(new Set(Object.values(frozen.clip_sha256s).filter((sha) => /^[0-9a-f]{64}$/.test(sha as string))).size, 16);
});
for (const [what, spoil, reason] of [
  ["a line is reworded", (m) => reword(m.script), /lines are not the frozen ones/],
  ["another voice is named", (m) => writeFileSync(m.script, readFileSync(m.script, "utf8").replace("Microsoft Heera", "Microsoft Ravi")), /lines are not the frozen ones/],
  ["a clip is remade", (m) => writeFileSync(join(m.clips, "queue.en.2.wav"), wav({ tag: 16, peak: 9_000 })), /clips are not the frozen ones: queue\.en\.2/],
  ["nothing was frozen", (m) => writeFileSync(m.frozen, ""), /frozen\.json cannot be read/],
  ["the script cannot be used", (m) => writeFileSync(m.script, "{}"), /not usable/],
] as [string, (m: ReturnType<typeof speechPaths>) => void, RegExp][]) {
  test(`nothing is sent when ${what}`, async () => {
    const { project, mine } = both();
    spoil(mine);
    const dry = await startSpeech(project, COMPUTER);
    assert.deepEqual([dry.exitCode, dry.calls.length], [1, 0]);
    assert.match(project.output.join("\n"), /Live mode will refuse to start/);
    project.output.length = 0;
    const { calls, exitCode } = await startSpeech(project, [...HEAR, ...COMPUTER]);
    assert.deepEqual([calls.length, exitCode, existsSync(mine.ledger)], [0, 2, false]);
    assert.match(project.output.join("\n"), reason);
  });
}
test("the ledger and the receipt name the script before the first reservation", async () => {
  const { project, mine, receipt } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  const [first, second] = readFileSync(mine.ledger, "utf8").split("\n").slice(0, 2).map((line) => JSON.parse(line));
  assert.deepEqual([first.type, second.type, first.script_sha256], ["stage_start", "reserve", scriptHash(readVoiceScript(mine.script))]);
  assert.equal(receipt().script_sha256, first.script_sha256);
  await startSpeech(project, HEAR);
  assert.equal("script_sha256" in readJson(project.receipts().at(-1)!), false); // a person has no script
});
test("freezing a new script later does not get past the ledger", async () => {
  const { project, mine } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  reword(mine.script);
  freeze(mine);
  project.output.length = 0;
  const { calls, exitCode } = await startSpeech(project, [...CORRECTED, ...COMPUTER]);
  assert.deepEqual([calls.length, exitCode], [0, 2]);
  assert.match(project.output.join("\n"), /lines the computer voices read changed/);
});
test("a ledger with a senseless script hash is not trusted", async () => {
  const { project, mine } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  const [first] = readFileSync(mine.ledger, "utf8").split("\n");
  writeFileSync(mine.ledger, `${JSON.stringify({ ...JSON.parse(first), script_sha256: "x" })}\n`);
  assert.throws(() => summariseSpeech(mine.ledger), /does not say what the stage was made of/);
});

// ---- Making the clips ----

const maker = (jobs: SpeakJob[]): Partial<SpeechDependencies> => ({
  speak: (given) => given.forEach((job, i) => (jobs.push(job), writeFileSync(job.path, wav({ tag: i + 1, peak: 6_000 })))),
  convert: (from, to) => copyFileSync(from, to),
});
test("the clips are made from the lines, each with the voice of its language", async () => {
  const { project, mine } = both();
  const jobs: SpeakJob[] = [];
  const { exitCode, calls } = await startSpeech(project, ["--make", ...COMPUTER], undefined, undefined, maker(jobs));
  assert.deepEqual([exitCode, calls.length, jobs.length], [0, 0, 16]);
  const { lines, voices } = readVoiceScript(mine.script);
  clipSlots().forEach(({ name, language }, i) => assert.deepEqual([jobs[i].text, jobs[i].voice], [lines[name], voices[language]]));
  assert.deepEqual(readFileSync(join(mine.clips, "queue.en.2.wav")), wav({ tag: 16, peak: 6_000 }));
});
test("clips are never made again once one was sent", async () => {
  const { project, mine } = both();
  await startSpeech(project, [...HEAR, ...COMPUTER]);
  const before = readFileSync(join(mine.clips, "queue.en.2.wav"));
  const jobs: SpeakJob[] = [];
  assert.equal((await startSpeech(project, ["--make", ...COMPUTER], undefined, undefined, maker(jobs))).exitCode, 2);
  assert.equal(jobs.length, 0);
  assert.deepEqual(readFileSync(join(mine.clips, "queue.en.2.wav")), before);
});
test("clips are only made for the computer-voice check, and a missing voice is said plainly", async () => {
  const { project } = both();
  const jobs: SpeakJob[] = [];
  assert.equal((await startSpeech(project, ["--make"], undefined, undefined, maker(jobs))).exitCode, 2);
  assert.equal((await startSpeech(project, ["--make", "--live", ...HEAR.slice(1), ...COMPUTER], undefined, undefined, maker(jobs))).exitCode, 2);
  assert.equal(jobs.length, 0);
  project.output.length = 0;
  const speak = () => {
    throw new Error("zqx");
  };
  assert.equal((await startSpeech(project, ["--make", ...COMPUTER], undefined, undefined, { speak })).exitCode, 1);
  assert.match(project.output.join("\n"), /No clips were made\. This needs Windows/);
});
test("the dry run says which test it is, with its own limit", async () => {
  const { project } = both();
  await startSpeech(project, COMPUTER);
  const screen = project.output.join("\n");
  assert.match(screen, /DRY RUN of the computer-voice check/);
  assert.ok(screen.includes(VOICES.computer.note) && screen.includes("Local limit: ₹3.00") && screen.includes("Clips ready: 16 of 16"));
});
