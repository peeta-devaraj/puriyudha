// Her voice: which lines she has, how they are asked for, what that may cost, and that a
// recording is only ever used while it says what her bubble says. Sarvam is always faked.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../scripts/her-voice.ts";
import type { VoiceDependencies } from "../scripts/her-voice.ts";
import { onlineFiles } from "../scripts/build-online.ts";
import { everyClip, react } from "../src/core/doll.ts";
import type { Probabilities } from "../src/core/types.ts";
import { HER_VOICE_MAX_BUDGET_INR, NOT_ENOUGH_ID, SPEAK_VOICES } from "../src/settings.ts";
import { buildSpeakRequest, parseSpeakResponse } from "../src/speech/bulbul.ts";
import { herVoice, readRecordings, speakMicroInr, spentOnVoice, voicePaths } from "../src/speech/her-voice.ts";
import { createHandler } from "../src/web/handler.ts";
import { deck, failure, KEY, ok, optionIds, PROJECT, readJson, tempFolder } from "./helpers.ts";

const VOICE = SPEAK_VOICES[1];
const lines = everyClip(deck);
const nameOf = (id: string) => deck.find((card) => card.id === id)!.name_en;
const reading = (parts: Record<string, number>): Probabilities => {
  const rest = (1 - Object.values(parts).reduce((a, b) => a + b, 0)) / (optionIds.length - Object.keys(parts).length);
  return Object.fromEntries(optionIds.map((id) => [id, parts[id] ?? rest]));
};
const mp3 = (text: string) => Buffer.concat([Buffer.from("ID3"), Buffer.alloc(3_000, text)]);
const spoken = (text: string) => ok({ request_id: "x", audios: [mp3(text).toString("base64")] });

type Sent = { url: string; body: Record<string, unknown>; key: string };
function studio(answer: (sent: Sent, number: number) => Response = ({ body }) => spoken(String(body.text)), env: Record<string, string> = {}) {
  const root = tempFolder();
  for (const path of ["src/decks/cs-ml.json", "public/index.html", "public/icon.svg", "public/style.css", "fixtures/recorded-round.json", "fixtures/other-line.json", "receipts/run-1-20261225105059198.json"]) {
    cpSync(join(PROJECT, path), join(root, path), { recursive: true });
  }
  mkdirSync(join(root, "receipts"), { recursive: true });
  const [sent, printed]: [Sent[], string[]] = [[], []];
  let now = Date.parse("2026-12-26T18:00:00+05:30");
  const deps: VoiceDependencies = {
    root,
    env: { SARVAM_API_KEY: KEY, HER_VOICE_BUDGET_INR: "5", ...env },
    source: "fake",
    print: (line) => void printed.push(line),
    now: () => now,
    sleep: async (ms) => void (now += ms),
    fetchImpl: (async (url: string, init: RequestInit) => {
      const one = { url, body: JSON.parse(String(init.body)), key: new Headers(init.headers).get("api-subscription-key")! };
      sent.push(one);
      now += 100;
      return answer(one, sent.length);
    }) as unknown as typeof fetch,
  };
  return { root, sent, printed, deps, run: (...argv: string[]) => main(argv, deps) };
}

// ---- Her lines ----

test("there is one recording to make for every line she can say, and no two share a name", () => {
  assert.equal(lines.length, 4 + 4 * 12);
  assert.equal(new Set(lines.map((line) => line.clip)).size, lines.length);
  for (const { clip } of lines) assert.match(clip, /^[a-z_]+(\.[a-z_]+)?$/); // it becomes a file name
});
test("whatever she says, its recording says the same. Only when torn does the bubble say more", () => {
  const texts = new Map(lines.map(({ clip, text }) => [clip, text]));
  const heard = new Set<string>();
  const says = (...readings: Probabilities[]) => {
    const { says: bubble, clip } = react(readings, nameOf);
    heard.add(clip);
    if (clip === "stuck") assert.match(bubble, /^I'm stuck between .+ and .+\. What's different\?$/);
    else assert.equal(texts.get(clip), bubble);
  };
  says();
  for (const { id } of deck) {
    const other = deck.find((card) => card.id !== id)!.id;
    says(reading({ [id]: 0.9 }));
    says(reading({ [id]: 0.9 }), reading({ [id]: 0.95 }));
    says(reading({ [other]: 0.9 }), reading({ [id]: 0.9 }));
    says(reading({ [id]: 0.6 }));
    says(reading({ [id]: 0.45, [other]: 0.4 }));
    says(reading({ [id]: 0.9 }), reading({ [id]: 0.5 }));
  }
  says(reading({ [NOT_ENOUGH_ID]: 0.9 }));
  assert.deepEqual([...heard].sort(), lines.map(({ clip }) => clip).sort());
});

// ---- Asking Bulbul ----

test("a request holds her line, the voice and the format, and nothing else", async () => {
  assert.deepEqual(JSON.parse(buildSpeakRequest("Is it Stack?", VOICE)), {
    text: "Is it Stack?", language_code: "en-IN", model: "bulbul:v4-flash", speaker: VOICE, speech_sample_rate: 24_000, output_audio_codec: "mp3",
  });
  const { sent, run, printed } = studio();
  assert.equal(await run("--live", "--voice", VOICE), 0);
  assert.deepEqual(sent.map(({ body }) => body.text), lines.map(({ text }) => text));
  assert.ok(sent.every(({ url, key }) => url === "https://api.sarvam.ai/text-to-speech" && key === KEY));
  assert.ok(!printed.join("\n").includes(KEY));
});
for (const [what, json] of [
  ["nothing", undefined],
  ["no recordings", { audios: [] }],
  ["two recordings", { audios: ["AAAA", "AAAA"] }],
  ["text that is not base64", { audios: ["not a recording!"] }],
  ["a recording that is far too short", { audios: [Buffer.from("ID3").toString("base64")] }],
  ["another kind of file", { audios: [Buffer.alloc(5_000, "RIFF").toString("base64")] }],
] as const) {
  test(`a reply with ${what} is refused`, () => assert.throws(() => parseSpeakResponse(json), /Bulbul invalid_response/));
}

// ---- What may be sent, and what it may cost ----

test("without --live nothing is sent, whatever the environment says", async () => {
  const { sent, run, printed, root } = studio();
  assert.equal(await run(), 0);
  assert.match(printed.join("\n"), /DRY RUN.*Lines she has: 52, .*Recordings ready: 0 of 52/s);
  assert.deepEqual([sent.length, existsSync(voicePaths(root).ledger)], [0, false]);
});
for (const [what, argv, env] of [
  ["no key", ["--live", "--try"], { SARVAM_API_KEY: "" }],
  ["no limit", ["--live", "--try"], { HER_VOICE_BUDGET_INR: "" }],
  ["a limit above the most allowed", ["--live", "--try"], { HER_VOICE_BUDGET_INR: String(HER_VOICE_MAX_BUDGET_INR + 1) }],
  ["a voice that is not on the list", ["--live", "--voice", "shubh"], {}],
  ["both ways at once", ["--live", "--try", "--voice", VOICE], {}],
  ["neither way", ["--live"], {}],
  ["a voice but no --live", ["--voice", VOICE], {}],
] as const) {
  test(`refused, with nothing sent: ${what}`, async () => {
    const { sent, run } = studio(undefined, env);
    assert.deepEqual([await run(...argv), sent.length], [2, 0]);
  });
}
test("choosing a voice makes one sample each, away from the game", async () => {
  const { sent, run, root } = studio();
  assert.equal(await run("--live", "--try"), 0);
  assert.deepEqual(sent.map(({ body }) => body.speaker), SPEAK_VOICES);
  assert.ok(SPEAK_VOICES.every((voice) => existsSync(join(voicePaths(root).samples, `${voice}.mp3`))));
  assert.deepEqual([readRecordings(root), spentOnVoice(root).attempts], [null, 3]);
});
test("the limit holds across runs, and every attempt counts in full, also a failed one", async () => {
  const first = speakMicroInr(lines[0].text) + speakMicroInr(lines[1].text);
  const { sent, run, root, printed } = studio((_, number) => (number === 1 ? failure(500) : spoken("x")), { HER_VOICE_BUDGET_INR: String(first / 1_000_000) });
  assert.equal(await run("--live", "--voice", VOICE), 1);
  assert.deepEqual([sent.length, spentOnVoice(root)], [2, { attempts: 2, microInr: first }]);
  assert.match(printed.join("\n"), /Stopped: Limit reached: local_budget/);
  assert.equal(await run("--live", "--voice", VOICE), 1);
  assert.equal(sent.length, 2);
});
test("a busy Sarvam is asked once more, and both attempts are counted", async () => {
  const { sent, run, root } = studio((one, number) => (number === 1 ? failure(503) : spoken(String(one.body.text))));
  assert.equal(await run("--live", "--voice", VOICE), 0);
  assert.deepEqual([sent.length, spentOnVoice(root).attempts], [53, 53]);
});
test("a refused key stops everything at once. Three failures in a row do too", async () => {
  const refused = studio(() => failure(403));
  assert.deepEqual([await refused.run("--live", "--voice", VOICE), refused.sent.length], [1, 1]);
  const broken = studio(() => failure(500));
  assert.deepEqual([await broken.run("--live", "--voice", VOICE), broken.sent.length], [1, 3]);
});
test("a second run makes only what is missing. Another voice makes them all again", async () => {
  const { sent, run } = studio((one, number) => (number === 5 ? failure(500) : spoken(String(one.body.text))), { HER_VOICE_BUDGET_INR: "10" });
  assert.equal(await run("--live", "--voice", VOICE), 1);
  assert.equal(await run("--live", "--voice", VOICE), 0);
  assert.deepEqual([sent.length, sent.at(-1)!.body.text], [53, lines[4].text]);
  assert.equal(await run("--live", "--voice", SPEAK_VOICES[0]), 0);
  assert.equal(sent.length, 105);
});
test("a lost or changed spending record stops the next run before it sends anything", async () => {
  const { sent, run, root, printed } = studio();
  await run("--live", "--voice", VOICE);
  const { ledger } = voicePaths(root);
  const whole = readFileSync(ledger, "utf8");
  assert.match(whole, /"voice":"ishita_en_stories"/);
  writeFileSync(ledger, whole.replace('"voice":"ishita_en_stories"', '"voice":"nupur_en_kids"'));
  assert.equal(await run("--live", "--voice", SPEAK_VOICES[0]), 2);
  rmSync(ledger);
  assert.equal(await run("--live", "--voice", SPEAK_VOICES[0]), 2);
  assert.equal(sent.length, 52);
  assert.match(printed.at(-1)!, /it is missing, but recordings exist/);
});

// ---- In the game ----

test("both servers offer exactly the recordings that are whole and still say her line", async () => {
  const { root, run } = studio();
  await run("--live", "--voice", VOICE);
  assert.equal(herVoice(root, deck).size, 52);
  const { list, folder } = voicePaths(root);
  const recordings = readJson(list);
  recordings.clips["guess.stack"].text = "Is it a Stack?"; // her wording changed since
  writeFileSync(list, JSON.stringify(recordings));
  writeFileSync(join(folder, "guess.queue.mp3"), mp3("another file"));
  rmSync(join(folder, "stuck.mp3"));
  const left = lines.map(({ clip }) => clip).filter((clip) => !["guess.stack", "guess.queue", "stuck"].includes(clip));
  assert.deepEqual([...herVoice(root, deck).keys()], left);

  for (const path of ["src/client", "src/core", "src/learn", "src/settings.ts"]) cpSync(join(PROJECT, path), join(root, path), { recursive: true });
  const files = onlineFiles(root);
  assert.deepEqual(JSON.parse(String(files.get("game.json"))).voice, left);
  assert.deepEqual([...files.keys()].filter((path) => path.startsWith("voice/")), left.map((clip) => `voice/${clip}.mp3`));

  const origin = "http://127.0.0.1:4180";
  const call = createHandler({ root, deck, origin, source: "test_data", transport: { fetchImpl: fetch, key: "none" } });
  const answer = await call(new Request(`${origin}/voice/still.recursion.mp3`));
  assert.deepEqual([answer.status, answer.headers.get("content-type")], [200, "audio/mpeg"]);
  assert.match(answer.headers.get("content-security-policy")!, /default-src 'none'/);
  assert.ok(Buffer.from(await answer.arrayBuffer()).equals(readFileSync(join(folder, "still.recursion.mp3"))));
  for (const path of ["/voice/guess.queue.mp3", "/voice/clips.json", "/voice/../../receipts/ledger.jsonl"]) assert.equal((await call(new Request(origin + path))).status, 404);
});
test("the recordings in this folder are real, whole and all of one voice, or there are none", () => {
  const recordings = readRecordings(PROJECT);
  if (recordings === null) return assert.equal(herVoice(PROJECT, deck).size, 0);
  assert.equal(recordings.source, "live");
  assert.deepEqual([...herVoice(PROJECT, deck).keys()], lines.map(({ clip }) => clip));
  assert.equal(new Set(Object.values(recordings.clips).map(({ voice }) => voice)).size, 1);
});
