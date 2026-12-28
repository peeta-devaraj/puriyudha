import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { stripTypeScriptTypes } from "node:module";
import { findForbidden } from "../src/core/guard.ts";
import { buildBeliefRequest } from "../src/sarvam/prism.ts";
import { createHandler } from "../src/web/handler.ts";
import { loadReplay } from "../src/web/replay.ts";
import { standIn } from "../src/web/standin.ts";
import { candidates, card, deck, failure, KEY, ok, PROJECT, readJson, reply, respond, tempFolder } from "./helpers.ts";

const ORIGIN = "http://127.0.0.1:4180";
function server(behave: () => Response | Promise<Response> = () => ok(reply("stack", 0.9)), extra: object = {}) {
  const sent: { url: string; body: string }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: String(init.body) });
    return behave();
  }) as unknown as typeof fetch;
  const handler = createHandler({ root: PROJECT, deck, origin: ORIGIN, source: "test_data", transport: { fetchImpl, key: KEY, sleep: async () => {}, ...extra } });
  const ask = (body: unknown, headers: Record<string, string> = {}, method = "POST") =>
    handler(new Request(`${ORIGIN}/api/believe`, { method, headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body) }));
  return { handler, sent, ask, get: (path: string, method = "GET") => handler(new Request(`${ORIGIN}${path}`, { method })) };
}

test("a line goes in and the raw numbers come out", async () => {
  const { ask, sent } = server();
  const response = await ask({ lines: ["one", "two"] });
  assert.equal(response.status, 200);
  const json = await response.json();
  assert.deepEqual(Object.keys(json), ["source", "probabilities"]);
  assert.equal(json.source, "test_data");
  assert.equal(json.probabilities.stack, 0.9);
  assert.equal(sent[0].body, buildBeliefRequest(["one", "two"], candidates));
});

for (const [what, body] of [
  ["the card is sent along", { lines: ["one"], card_id: "stack" }],
  ["lines is missing", {}],
  ["there are no lines", { lines: [] }],
  ["there are six lines", { lines: Array(6).fill("a") }],
  ["a line is not text", { lines: [1] }],
  ["a line is empty", { lines: [""] }],
  ["a line is not tidy", { lines: [" a"] }],
  ["a line has a control character", { lines: ["a\u0000b"] }],
  ["a line is over 200 characters", { lines: ["x".repeat(201)] }],
  ["it is a list", []],
  ["it is null", null],
  ["it is not JSON", "{lines:"],
] as [string, unknown][]) {
  test(`refused without asking her: ${what}`, async () => {
    const { ask, sent } = server();
    assert.equal((await ask(body)).status, 400);
    assert.equal(sent.length, 0);
  });
}
test("five lines of 200 Tamil letters still fit", async () => {
  assert.equal((await server().ask({ lines: Array(5).fill("ழ".repeat(200)) })).status, 200);
});

for (const [what, headers, status] of [
  ["another site", { origin: "https://example.com" }, 403],
  ["another port", { origin: "http://127.0.0.1:9999" }, 403],
  ["a plain form", { "content-type": "text/plain" }, 415],
] as [string, Record<string, string>, number][]) {
  test(`refused: a question from ${what}`, async () => {
    const { ask, sent } = server();
    assert.equal((await ask({ lines: ["one"] }, headers)).status, status);
    assert.equal(sent.length, 0);
  });
}
test("refused: no origin, too large, or another method", async () => {
  const { handler, ask, sent } = server();
  const bare = new Request(`${ORIGIN}/api/believe`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"lines":["one"]}' });
  assert.equal((await handler(bare)).status, 403);
  assert.equal((await ask({ lines: ["one"], pad: "x".repeat(8_000) })).status, 413);
  assert.equal((await ask(null, {}, "GET")).status, 405);
  assert.equal(sent.length, 0);
});
test("the server answers to its own name only", async () => {
  const { handler } = server();
  assert.equal((await handler(new Request("http://evil.test:4180/"))).status, 421);
});

for (const [what, behave, status, error] of [
  ["503 twice", () => failure(503), 502, "unreachable"],
  ["500", () => failure(500), 502, "unreachable"],
  ["no credit", () => failure(402, "insufficient_quota_error"), 503, "closed"],
  ["a refused key", () => failure(403, "invalid_api_key_error"), 503, "closed"],
  ["seat budget used up", () => failure(429, "seat_budget_exhausted_error"), 503, "closed"],
  ["a broken connection", () => Promise.reject(new TypeError(`x ${KEY}`)), 502, "unreachable"],
  ["a missing option", () => respond(200, { answers: { concept: { type: "choice", choice: "stack", probabilities: { stack: 1 } } } }), 502, "bad_reply"],
  ["numbers that do not add up", () => ok({ answers: { concept: { type: "choice", choice: "stack", probabilities: Object.fromEntries(candidates.map((c) => [c.id, 0.5])) } } }), 502, "bad_reply"],
  ["a web page", () => respond(200, "<html>zqx private</html>"), 502, "bad_reply"],
] as [string, () => Response | Promise<Response>, number, string][]) {
  test(`her trouble is told plainly and leaks nothing: ${what}`, async () => {
    const response = await server(behave).ask({ lines: ["zqx private words"] });
    assert.equal(response.status, status);
    assert.equal(await response.text(), JSON.stringify({ error }));
  });
}
test("silence is a timeout", async () => {
  const response = await server(() => new Promise<Response>(() => {}), { timeoutMs: 20 }).ask({ lines: ["one"] });
  assert.deepEqual([response.status, await response.json()], [504, { error: "timeout" }]);
});

// ---- Files ----

test("only listed files are served", async () => {
  const { get } = server();
  for (const path of ["/.env", "/.git/config", "/receipts/ledger.jsonl", "/fixtures/owner-explanations.json", "/src/sarvam/prism.ts", "/src/web/handler.ts", "/speech-private/transcripts.txt", "/../package.json", "/%2e%2e/package.json", "/public/index.html", "/src/client/", "//style.css"]) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await get("/", "POST")).status, 405);
});
test("every reply carries a strict policy and is not cached", async () => {
  const { get } = server();
  for (const path of ["/", "/style.css", "/src/client/app.ts", "/game.json", "/nowhere"]) {
    const { headers } = await get(path);
    assert.match(headers.get("content-security-policy")!, /default-src 'none'.*connect-src 'self'/);
    assert.doesNotMatch(headers.get("content-security-policy")!, /unsafe|https?:|\*/);
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
  }
});
test("every module the page needs is served as plain JavaScript", async () => {
  const { get } = server();
  const seen = new Set<string>();
  const queue = ["/src/client/app.ts"];
  while (queue.length > 0) {
    const path = queue.pop()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type")!, /^text\/javascript/);
    const code = await response.text();
    assert.equal(code, stripTypeScriptTypes(code)); // nothing left to strip
    assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|document\.write|eval\(|localStorage|sessionStorage|node:/, path);
    for (const [, from] of code.matchAll(/^(?:import|export)\b[^;]*?from "([^"]+)"/gm)) queue.push(new URL(from, `${ORIGIN}${path}`).pathname);
  }
  assert.ok(seen.has("/src/core/guard.ts") && seen.has("/src/settings.ts"));
});
test("the page has no inline script or style and asks for nothing outside", async () => {
  const html = await (await server().get("/")).text();
  assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=|https?:\/\/(?!www\.w3\.org)/);
  assert.doesNotMatch(readFileSync(join(PROJECT, "public", "style.css"), "utf8"), /url\(|@import/);
});

// ---- Offline ----

// Until Work Order 3 no way to go live existed at all. Now there is one, in one place.
test("only the start command can reach the network, and only the gate reads the key", () => {
  const folder = join(PROJECT, "src", "web");
  const files = [...readdirSync(folder).map((f) => join(folder, f)), join(PROJECT, "scripts", "serve.ts")];
  const holding = (what: RegExp) => files.filter((f) => what.test(readFileSync(f, "utf8"))).map((f) => f.replaceAll("\\", "/").split("/").at(-1)).sort();
  assert.deepEqual(holding(/globalThis\.fetch|(?<![\w.])fetch\(/), ["serve.ts"]);
  assert.deepEqual(holding(/SARVAM_API_KEY/), ["gate.ts", "serve.ts"]);
  assert.deepEqual(holding(/process\.env/), ["serve.ts"]);
});
test("the stand-in is blind: it sees the request and passes the same checks as Prism", async () => {
  const { handler } = server();
  assert.ok(handler);
  const offline = createHandler({ root: PROJECT, deck, origin: ORIGIN, source: "test_data", transport: { fetchImpl: standIn, key: "offline" } });
  const ask = async (line: string) => (await (await offline(new Request(`${ORIGIN}/api/believe`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ lines: [line] }) }))).json()).probabilities;
  const vague = await ask("hello there");
  assert.equal(Object.entries(vague).sort((a, b) => (b[1] as number) - (a[1] as number))[0][0], "not_enough_yet");
  assert.ok((await ask("the most recent one is on top of the pile, so undo")).stack >= 0.8);
});

// ---- The recorded round ----

const replay = loadReplay(PROJECT, candidates);
test("the replay is exactly what the receipt says", () => {
  const receipt = readJson(join(PROJECT, "receipts", "run-1-20261225105059198.json"));
  assert.equal(receipt.source, "live");
  assert.deepEqual(replay.steps.map((s) => s.probabilities), [26, 27, 28].map((n) => receipt.requests[n - 1].probabilities));
  assert.deepEqual([replay.card_id, replay.commit, replay.provenance], ["dynamic_programming", receipt.commit, "ai-assisted-development"]);
  assert.equal(replay.provenance, receipt.input.provenance);
});
test("the replayed lines are the ones that were sent: their requests have the ledger's sizes", () => {
  const reserves = readFileSync(join(PROJECT, "receipts", "ledger.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.type === "reserve");
  const lines = replay.steps.map((s) => s.line);
  assert.equal(reserves.length, 47);
  assert.deepEqual([1, 2, 3].map((n) => Buffer.byteLength(buildBeliefRequest(lines.slice(0, n), candidates))), [26, 27, 28].map((n) => reserves[n - 1].body_bytes));
  if (existsSync(join(PROJECT, "fixtures", "owner-explanations.json"))) {
    const { entries } = readJson(join(PROJECT, "fixtures", "owner-explanations.json"));
    assert.deepEqual(entries.find((e: { card_id: string; kind: string }) => e.card_id === "dynamic_programming" && e.kind === "clear").lines, lines);
  }
});
test("the answer to the wrong choice is the one that was saved, from the real Prism", () => {
  const saved = readJson(join(PROJECT, "fixtures", "other-line.json"));
  assert.deepEqual(replay.other, { line: saved.line, probabilities: saved.probabilities, asked_at: saved.asked_at });
  assert.deepEqual([saved.source, saved.model, saved.heard_before], ["live", replay.model, 1]); // after the first recorded line, where the choice is
});
test("a replay that points at the wrong result, or at a test receipt, does not load", () => {
  const good = readJson(join(PROJECT, "fixtures", "recorded-round.json"));
  const receipt = readJson(join(PROJECT, "receipts", good.receipt));
  const other = readJson(join(PROJECT, "fixtures", "other-line.json"));
  const load = (round: object, from: object, wrong: object = other) => {
    const root = tempFolder();
    for (const folder of ["fixtures", "receipts"]) mkdirSync(join(root, folder));
    writeFileSync(join(root, "fixtures", "recorded-round.json"), JSON.stringify(round));
    writeFileSync(join(root, "receipts", good.receipt), JSON.stringify(from));
    writeFileSync(join(root, "fixtures", "other-line.json"), JSON.stringify(wrong));
    return loadReplay(root, candidates);
  };
  assert.deepEqual(load(good, receipt), replay);
  assert.throws(() => load({ ...good, request_numbers: [26, 27, 5] }, receipt), /another request/);
  assert.throws(() => load({ ...good, request_numbers: [26, 27] }, receipt), /without a result/);
  assert.throws(() => load(good, { ...receipt, source: "fake" }), /complete live receipt/);
  assert.throws(() => load(good, { ...receipt, status: "incomplete" }), /complete live receipt/);
  assert.throws(() => load(good, receipt, { ...other, source: "fake" }), /real answer/);
  assert.throws(() => load(good, receipt, { ...other, line: good.lines[1] }), /in the recorded round already/);
  assert.throws(() => load(good, receipt, { ...other, probabilities: { ...other.probabilities, recursion: 0.5 } }), /do not add up/);
});
test("the replayed lines pass the same guard as typed ones", () => {
  for (const { line } of replay.steps) assert.deepEqual(findForbidden(line, card("dynamic_programming")), []);
});

// ---- The rubric ----

test("the rubric covers every key point, and the owner approved the content", () => {
  const cards = readFileSync(join(PROJECT, "docs", "KEY_POINT_RUBRIC.md"), "utf8").split("## The cards")[1];
  for (const c of deck) {
    assert.equal(c.key_points_approved, true, c.id);
    const part = cards.split(`(\`${c.id}\`)`)[1].split("\n### ")[0];
    assert.ok(part.includes(c.source_url), c.id);
    const rows = part.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Key")).map((l) => l.split("|").map((s) => s.trim()));
    assert.deepEqual(rows.map((r) => r[1]), c.key_points, c.id);
    for (const row of rows) assert.deepEqual(findForbidden(row[2], c), [], `${c.id}: ${row[2]}`);
  }
});
