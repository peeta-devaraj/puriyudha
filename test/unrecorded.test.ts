// Work Order 3R. When what an attempt cost can't be written down, live play stops, and
// it stays stopped. All of this uses the real file ledger and a pretend Sarvam.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { serve } from "../scripts/serve.ts";
import { costMicroInr, reservationMicroInr } from "../src/runner/ledger.ts";
import { buildBeliefRequest } from "../src/sarvam/prism.ts";
import { HEAR_ENDPOINT, MAX_LINE_CHARACTERS, MAX_LINES, MICRO_INR, THRESHOLD } from "../src/settings.ts";
import { audioMicroInr } from "../src/speech/ledger.ts";
import { fileBudget, playPaths, summarisePlay } from "../src/web/budget.ts";
import { createHandler } from "../src/web/handler.ts";
import { createLimiter } from "../src/web/limiter.ts";
import { candidates, deck, failure, KEY, ok, PROJECT, reply, respond, tempFolder, until } from "./helpers.ts";
import { wav } from "./speech-helpers.ts";

const ORIGIN = "http://127.0.0.1:4180";
const START = Date.parse("2026-12-26T04:00:00Z");
const WIDE = { attempts: 300, budgetMicroInr: 10 * MICRO_INR };
const OPENING = { microphone: true, data_settings_checked: "2026-12-25" };
const TOKENS = 67_891; // the reply Dot used
const ONE_LINE = reservationMicroInr(Buffer.byteLength(buildBeliefRequest(["one"], candidates)));
const time = { now: START };
type Behave = (number: number) => Response | Promise<Response>;
const well: Behave = () => ok(reply("stack", 0.9));

async function server(root: string, behave: Behave = well, limits = WIDE, timeoutMs?: number) {
  const sent: string[] = [];
  const reports: string[] = [];
  const fetchImpl = (async (url: string) => (sent.push(url), behave(sent.length))) as unknown as typeof fetch;
  const budget = fileBudget({ root, limits, now: () => time.now, sleep: async () => {} });
  await budget.open(OPENING);
  const transport = { fetchImpl, key: KEY, sleep: async () => {}, ...(timeoutMs === undefined ? {} : { timeoutMs }) };
  const limiter = createLimiter({ perMinute: 1_000, atOnce: 1_000 }, () => time.now);
  const handler = createHandler({ root: PROJECT, deck, origin: ORIGIN, source: "live", microphone: true, budget, limiter, report: (p) => reports.push(p), transport });
  const post = async (path: string, type: string, body: BodyInit) => {
    const response = await handler(new Request(`${ORIGIN}${path}`, { method: "POST", headers: { origin: ORIGIN, "content-type": type }, body }));
    return [response.status, (await response.json()).error ?? "answered"];
  };
  return {
    sent, reports, budget,
    ask: (lines = ["one"]) => post("/api/believe", "application/json", JSON.stringify({ lines })),
    hear: () => post("/api/hear", "audio/wav", new Uint8Array(wav())),
    isOpen: async () => (await (await handler(new Request(`${ORIGIN}/game.json`))).json()).open,
  };
}
const CLOSED = [503, "closed"];
const ANSWERED = [200, "answered"];
const spentIn = (root: string) => summarisePlay(playPaths(root).ledger, time.now);
const recordsIn = (root: string) => readFileSync(playPaths(root).ledger, "utf8").trim().split("\n").map((line) => JSON.parse(line));
// Somebody else holds the ledger while the reply is on its way.
const whileLocked = (root: string, behave: Behave): Behave => (number) => (writeFileSync(playPaths(root).lock, ""), behave(number));

// The real start command in a folder of its own.
async function start(root: string, env: Record<string, string> = {}, fetchImpl: () => Promise<Response> = async () => well(1)) {
  for (const folder of ["public", "src", "fixtures"]) if (!existsSync(join(root, folder))) cpSync(join(PROJECT, folder), join(root, folder), { recursive: true });
  mkdirSync(join(root, "receipts"), { recursive: true });
  cpSync(join(PROJECT, "receipts", "run-1-20261225105059198.json"), join(root, "receipts", "run-1-20261225105059198.json"));
  const output: string[] = [];
  let handler: ReturnType<typeof createHandler> | null = null;
  const { exitCode } = await serve(["--live"], {
    root, fetchImpl: fetchImpl as unknown as typeof fetch, print: (line) => output.push(line), now: () => time.now, sleep: async () => {},
    env: { SARVAM_API_KEY: KEY, APPROVED_PLAY_ATTEMPTS: "10", APPROVED_PLAY_BUDGET_INR: "0.25", PLAY_DATA_SETTINGS_CHECKED: "2026-12-25", ...env },
    open: async (make) => ((handler = make(ORIGIN) as ReturnType<typeof createHandler>), { server: null as never, origin: ORIGIN, close: async () => {} }),
  });
  const ask = async (lines: string[]) => (await handler!(new Request(`${ORIGIN}/api/believe`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ lines }) }))).status;
  return { exitCode, output: output.join("\n"), ask };
}

// ---- An outcome that can't be written ----

for (const [what, behave, call, tokens] of [
  ["a valid reply that ran far over", () => ok(reply("stack", 0.9, { tokens: TOKENS })), "ask", TOKENS],
  ["a malformed reply that ran far over", () => respond(200, { answers: {}, usage: { input_tokens: TOKENS } }), "ask", TOKENS],
  ["a failed reply that ran far over", () => respond(500, { usage: { input_tokens: TOKENS } }), "ask", TOKENS],
  ["a valid reply of the usual size", well, "ask", 600],
  ["a failed reply that reports no use", () => failure(500), "ask", undefined],
  ["a reply that never came", () => Promise.reject(new Error("gone")), "ask", undefined],
  ["a transcript", () => respond(200, { transcript: "words" }), "hear", undefined],
] as [string, Behave, "ask" | "hear", number | undefined][]) {
  test(`can't be recorded: ${what} stops live play for good`, async () => {
    time.now = START;
    const root = tempFolder();
    const { lock, stopped, ledger } = playPaths(root);
    const s = await server(root, whileLocked(root, behave));
    assert.deepEqual(await s[call](), CLOSED); // not even this answer is given
    rmSync(lock);
    assert.deepEqual([await s.ask(), await s.hear(), await s.isOpen(), s.sent.length], [CLOSED, CLOSED, false, 1]);

    // The whole reservation still counts, and the attempt is known to have no outcome.
    const { attempts, microInr, waiting } = spentIn(root);
    assert.deepEqual([attempts, microInr, waiting.length], [1, call === "hear" ? audioMicroInr(2) : ONE_LINE, 1]);
    const note = JSON.parse(readFileSync(stopped, "utf8"));
    assert.deepEqual([note.reservation, note.input_tokens, note.micro_inr], [2, tokens, tokens && costMicroInr(tokens)]);
    assert.match(s.reports.join("\n"), /attempt 2 cost could not be written down.*stays closed/);
    if (tokens) assert.match(s.reports.join("\n"), new RegExp(`${tokens} tokens`));

    // No later start opens it, not even hours later or with the stop file gone.
    const before = readFileSync(ledger, "utf8");
    for (const change of [() => {}, () => (time.now += 5 * 3_600_000), () => rmSync(stopped)]) {
      change();
      await assert.rejects(server(root), /not on record, so live play stays closed/);
      const again = await start(root);
      assert.equal(again.exitCode, 2);
      assert.match(again.output, /Refused\. The game did not start, and nothing was sent\.\n.*not on record/);
    }
    assert.equal(readFileSync(ledger, "utf8"), before);
  });
}

test("a first try whose outcome can't be recorded is not tried again", async () => {
  time.now = START;
  const root = tempFolder();
  const s = await server(root, whileLocked(root, (n) => (n === 1 ? failure(503) : well(n))));
  assert.deepEqual(await s.ask(), CLOSED);
  assert.equal(s.sent.length, 1);
});

test("an older copy of the record put back while she is thinking stops live play too", async () => {
  time.now = START;
  const root = tempFolder();
  const { ledger, stopped } = playPaths(root);
  let older = "";
  const calm = await server(root);
  const s = await server(root, () => (writeFileSync(ledger, older), well(1)));
  await calm.budget.reserve({ call: "decide", body_bytes: 100 }); // so that some request is open in the copy
  older = readFileSync(ledger, "utf8");
  assert.deepEqual(await s.ask(), CLOSED);
  assert.deepEqual([await s.ask(), await calm.ask(), s.sent.length, calm.sent.length], [CLOSED, CLOSED, 1, 0]);
  assert.equal(readFileSync(ledger, "utf8"), older); // nothing is written about a request that isn't there
  assert.equal(JSON.parse(readFileSync(stopped, "utf8")).input_tokens, 600);
  await assert.rejects(server(root), /not on record/);
});

// ---- Ordinary trouble is on record, so play goes on ----

for (const [what, behave, because, told] of [
  ["an error", () => failure(500), "http", [502, "unreachable"]],
  ["a malformed reply", () => respond(200, { answers: {} }), "invalid_response", [502, "bad_reply"]],
  ["a malformed reply within its reservation", () => respond(200, { answers: {}, usage: { input_tokens: 600 } }), "invalid_response", [502, "bad_reply"]],
  ["no connection", () => Promise.reject(new Error("gone")), "network", [502, "unreachable"]],
  ["no reply in time", () => new Promise<Response>(() => {}), "timeout", [504, "timeout"]],
] as [string, Behave, string, [number, string]][]) {
  test(`recorded as it should be: ${what} keeps its reservation, and play goes on`, async () => {
    time.now = START;
    const root = tempFolder();
    const s = await server(root, (n) => (n === 1 ? behave(n) : well(n)), WIDE, 40);
    assert.deepEqual(await s.ask(), told);
    const outcome = recordsIn(root).at(-1);
    assert.deepEqual([outcome.type, outcome.reservation, outcome.because], ["kept", 2, because]);
    assert.deepEqual([spentIn(root).microInr, spentIn(root).waiting], [ONE_LINE, []]);
    assert.deepEqual(await s.ask(), ANSWERED);
    assert.equal(existsSync(playPaths(root).stopped), false);
    assert.deepEqual(await (await server(root)).ask(), ANSWERED); // and so does a new start
  });
}
test("every attempt of a normal round has one outcome, retries and clips included", async () => {
  time.now = START;
  const root = tempFolder();
  const s = await server(root, (n) => (n === 2 ? failure(503) : s.sent[n - 1] === HEAR_ENDPOINT ? respond(200, { transcript: "words" }) : well(n)));
  for (const answer of [await s.ask(), await s.ask(), await s.hear()]) assert.deepEqual(answer, ANSWERED);
  assert.deepEqual(recordsIn(root).map((r) => r.because ?? r.type), ["open", "reserve", "settle", "reserve", "retried", "reserve", "settle", "reserve", "answered"]);
  assert.deepEqual(spentIn(root), { attempts: 4, microInr: 2 * costMicroInr(600) + ONE_LINE + audioMicroInr(2), overruns: 0, lastMinute: 4, waiting: [] });
});

// ---- Several servers, and a server that died ----

test("another server stops at once when one loses track, and so does another program", async () => {
  time.now = START;
  const root = tempFolder();
  const b = await server(root);
  const a = await server(root, whileLocked(root, () => ok(reply("stack", 0.9, { tokens: TOKENS }))));
  assert.deepEqual(await b.ask(), ANSWERED);
  assert.deepEqual(await a.ask(), CLOSED);
  rmSync(playPaths(root).lock);
  assert.equal(await b.isOpen(), false); // before it is even asked
  assert.deepEqual([await b.ask(), b.sent.length], [CLOSED, 1]);
  assert.match(b.reports.join(), /not on record/);
  await assert.rejects(promisify(execFile)(process.execPath, [join(import.meta.dirname, "budget-child.ts"), root, "300", "1"]), /not on record/);
  assert.equal(spentIn(root).attempts, 2);
  rmSync(playPaths(root).stopped);
  assert.deepEqual([await b.ask(), b.sent.length], [CLOSED, 1]); // deleting the file doesn't reopen it
});
test("if even the stop file can't be written, another server notices within 30 seconds", async () => {
  for (const behave of [well, () => failure(500)]) {
    time.now = START;
    const root = tempFolder();
    const b = await server(root);
    const a = await server(root, whileLocked(root, behave));
    await a.ask();
    for (const file of [playPaths(root).lock, playPaths(root).stopped]) rmSync(file);
    assert.deepEqual([await a.ask(), a.sent.length], [CLOSED, 1]); // the one that lost track never forgets
    time.now += 30_000;
    assert.deepEqual([await b.ask(), b.sent.length], [CLOSED, 0]);
  }
});
test("questions at the same moment: one loses track, and nothing more is sent afterwards", async () => {
  time.now = START;
  const root = tempFolder();
  const letGo: (() => void)[] = [];
  const s = await server(root, async (n) => {
    await new Promise<void>((done) => letGo.push(done));
    if (n === 1) writeFileSync(playPaths(root).lock, "");
    return ok(reply("stack", 0.9, { tokens: n === 1 ? TOKENS : 600 }));
  });
  const open = [s.ask(), s.ask(["two"])];
  await until(() => letGo.length >= 2);
  letGo[0]();
  assert.deepEqual(await open[0], CLOSED);
  rmSync(playPaths(root).lock);
  letGo[1]();
  assert.deepEqual(await open[1], ANSWERED); // it had already left, and its cost is on record
  assert.deepEqual([await s.ask(), s.sent.length], [CLOSED, 2]);
});
test("a server that died with a question open keeps the next start closed", async () => {
  time.now = START;
  const root = tempFolder();
  const s = await server(root, () => new Promise<Response>(() => {}), WIDE, 1_000);
  void s.ask();
  await until(() => s.sent.length >= 1);
  await assert.rejects(server(root), /not on record/);
});
test("a question that is merely still open doesn't stop another server", async () => {
  time.now = START;
  const root = tempFolder();
  const [a, b] = [await server(root), await server(root)];
  const reservation = await a.budget.reserve({ call: "decide", body_bytes: 100 });
  time.now += 5_000;
  assert.deepEqual(await b.ask(), ANSWERED);
  await a.budget.settle(reservation, 1);
  assert.deepEqual(await (await server(root)).ask(), ANSWERED);
});

// ---- The first live trial: 10 attempts and ₹0.25 ----

test("the trial sends 10 requests in all, retries and restarts included", async () => {
  time.now = START;
  const root = tempFolder();
  let sent = 0;
  const fetchImpl = async () => (++sent === 1 ? failure(503) : well(sent));
  const first = await start(root, {}, fetchImpl);
  assert.match(first.output, /0 of 10 attempts and ₹0\.00 of ₹0\.25/);
  for (let i = 0; i < 4; i++) assert.equal(await first.ask(["one"]), 200);
  assert.equal(sent, 5); // four answers and one retry
  const second = await start(root, {}, fetchImpl);
  assert.match(second.output, /5 of 10 attempts/);
  for (let i = 0; i < 5; i++) assert.equal(await second.ask(["one"]), 200);
  assert.equal(await second.ask(["one"]), 503);
  assert.equal(sent, 10);
  const third = await start(root, {}, fetchImpl);
  assert.deepEqual([third.exitCode, sent], [2, 10]);
  assert.match(third.output, /limits for live play are used up/);
});
test("ten of the largest questions, all failed, still fit into ₹0.25", async () => {
  const largest = Buffer.byteLength(buildBeliefRequest(Array.from({ length: MAX_LINES }, () => "அ".repeat(MAX_LINE_CHARACTERS)), candidates));
  assert.ok(10 * reservationMicroInr(largest) <= 0.25 * MICRO_INR);
  assert.equal(THRESHOLD, 0.8);
});

// ---- What the record cannot do ----

test("a missing outcome is noticed, wherever it was removed", async () => {
  time.now = START;
  const root = tempFolder();
  const { ledger } = playPaths(root);
  await (await server(root)).ask();
  const lines = readFileSync(ledger, "utf8").trimEnd().split("\n");
  writeFileSync(ledger, `${lines.slice(0, -1).join("\n")}\n`);
  await assert.rejects(server(root), /not on record/);
});
test("KNOWN LIMIT: whole attempts removed from the end, or an older copy put back, are not noticed", async () => {
  time.now = START;
  const root = tempFolder();
  const { ledger } = playPaths(root);
  const s = await server(root);
  await s.ask();
  const older = readFileSync(ledger, "utf8");
  await s.ask();
  assert.equal(spentIn(root).attempts, 2);
  writeFileSync(ledger, older);
  assert.equal(spentIn(root).attempts, 1); // docs/PLAY.md says so. If this ever fails, change it there too
  assert.deepEqual(await (await server(root)).ask(), ANSWERED);
});
