// The one-command start for somebody with a key of their own: what it asks, what it refuses,
// and that its answers pass the same gate as before. Nothing here can reach the network.
import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { askForLive, terminal } from "../scripts/play-live.ts";
import type { Ask } from "../scripts/play-live.ts";
import { buildBeliefRequest } from "../src/sarvam/prism.ts";
import { reservationMicroInr } from "../src/runner/ledger.ts";
import { MAX_LINE_CHARACTERS, MAX_LINES, MICRO_INR, PLAY_MAX_ATTEMPTS, PLAY_MAX_BUDGET_INR } from "../src/settings.ts";
import { checkPlay } from "../src/web/gate.ts";
import { candidates, deck, KEY } from "./helpers.ts";

const NOW = Date.parse("2026-12-29T07:00:00Z");

async function run(answers: string[], env: Record<string, string> = {}, now = NOW) {
  const asked: { question: string; isHidden: boolean }[] = [];
  const printed: string[] = [];
  const ask: Ask = async (question, isHidden = false) => (asked.push({ question, isHidden }), answers.shift() ?? assert.fail("one question too many"));
  const settings = await askForLive(ask, (line) => printed.push(line), env, now);
  return { settings, asked, printed: printed.join("\n") };
}

test("a key, a yes and Enter are enough, and the usual gate accepts them", async () => {
  const { settings, asked, printed } = await run([KEY, "yes", ""]);
  const { approval, problems } = checkPlay(settings!, deck, NOW);
  assert.deepEqual(problems, []);
  assert.deepEqual([approval!.key, approval!.limits], [KEY, { attempts: 60, budgetMicroInr: 2 * MICRO_INR }]);
  assert.match(printed, /goes to Sarvam/);
  assert.match(printed, /after 60 questions or ₹2/);
  assert.equal(asked.length, 3);
});

test("only the key is typed hidden, and it is never printed", async () => {
  const { asked, printed } = await run([` ${KEY} `, "y", "10"]);
  assert.deepEqual(asked.map((a) => a.isHidden), [true, false, false]);
  assert.doesNotMatch(printed + asked.map((a) => a.question).join(), new RegExp(KEY));
});

test("a key that is already set is used without asking for it", async () => {
  const { settings, asked } = await run(["yes", ""], { SARVAM_API_KEY: KEY, PORT: "4190" });
  assert.deepEqual([settings!.SARVAM_API_KEY, settings!.PORT, asked.length], [KEY, "4190", 2]);
});

for (const [what, answers] of [
  ["no key", [""]],
  ["data settings nobody looked at", [KEY, "no"]],
  ["Enter instead of a yes", [KEY, ""]],
  ["no questions at all", [KEY, "yes", "0"]],
  ["more questions than the game ever allows", [KEY, "yes", String(PLAY_MAX_ATTEMPTS + 1)]],
  ["a number that isn't one", [KEY, "yes", "1e2"]],
] as const) {
  test(`it doesn't start with ${what}, and says that nothing was sent`, async () => {
    const { settings, printed } = await run([...answers]);
    assert.equal(settings, null);
    assert.match(printed, /Nothing was sent\.$/);
  });
}

test("the date is never one the gate calls the future, at any hour in India", async () => {
  for (let hour = 0; hour < 24; hour += 1) {
    const now = Date.parse("2026-12-29T00:10:00+05:30") + hour * 3_600_000;
    const { settings } = await run([KEY, "yes", ""], {}, now);
    assert.deepEqual(checkPlay(settings!, deck, now).problems, []);
  }
});

test("the rupees cover the questions, even if every line is as long as allowed", async () => {
  const longest = buildBeliefRequest(Array.from({ length: MAX_LINES }, () => "க".repeat(MAX_LINE_CHARACTERS)), candidates);
  const most = reservationMicroInr(Buffer.byteLength(longest));
  for (const questions of [1, 60, PLAY_MAX_ATTEMPTS]) {
    const { settings } = await run([KEY, "yes", String(questions)]);
    const rupees = Number(settings!.APPROVED_PLAY_BUDGET_INR);
    assert.ok(rupees * MICRO_INR >= questions * most, `${questions} questions need ₹${(questions * most) / MICRO_INR}, got ₹${rupees}`);
    assert.ok(rupees <= PLAY_MAX_BUDGET_INR);
  }
});

// ---- The terminal, with pretend keystrokes ----

function typing() {
  const input = new PassThrough();
  const shown: string[] = [];
  const screen = new Writable({ write: (chunk, _encoding, done) => (shown.push(String(chunk)), done()) });
  return { ...terminal(input, screen), type: (keys: string) => input.write(keys), screen: () => shown.join("") };
}

for (const [how, press] of [
  ["typed letter by letter", async (type: (keys: string) => void) => { for (const letter of KEY) { type(letter); await wait(1); } }],
  ["pasted", async (type: (keys: string) => void) => void type(KEY)],
  ["corrected with the arrow keys and backspace", async (type: (keys: string) => void) => { type(`${KEY}x`); type("\u001b[D\u001b[C"); type("\u007f"); }],
] as const) {
  test(`a key that is ${how} arrives, and no part of it is on the screen`, async () => {
    const t = typing();
    const key = t.ask("Key: ", true);
    await press(t.type);
    t.type("\r");
    assert.equal(await key, KEY);
    const next = t.ask("Next? ");
    t.type("yes\r");
    assert.equal(await next, "yes");
    t.close();
    const seen = t.screen().replaceAll(/\u001b\[\d*[A-Z]/g, ""); // without the codes that move the cursor
    assert.match(seen, /^Key: \s*Next\? yes\s*$/);
  });
}

test("Ctrl+C at the key stops it instead of hanging", async () => {
  const t = typing();
  const key = t.ask("Key: ", true);
  t.type(KEY);
  t.type("\u0003");
  await assert.rejects(Promise.race([key, wait(2_000, "still waiting")]));
  assert.ok(!t.screen().includes(KEY));
});
