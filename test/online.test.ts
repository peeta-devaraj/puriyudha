// The online game: one shared spending limit that holds, a gate that stays shut without
// the owner, and the page as the host serves it.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { costMicroInr, reservationMicroInr } from "../src/runner/limits.ts";
import { buildBeliefRequest } from "../src/sarvam/prism.ts";
import { MICRO_INR, ONLINE_MAX_ATTEMPTS, ONLINE_MAX_BUDGET_INR, PLAY_ATTEMPTS_PER_MINUTE, PLAY_MAX_BUDGET_INR, PLAYER_QUESTIONS_PER_MINUTE, VISITOR_QUESTIONS_PER_HOUR } from "../src/settings.ts";
import { checkOnline } from "../src/online/gate.ts";
import { visitorOf } from "../src/online/site.ts";
import * as worker from "../src/online/worker.ts";
import { headersFor } from "../src/web/answers.ts";
import { CLIENT_FILES } from "../src/web/handler.ts";
import { inventory, onlineFiles } from "../scripts/build-online.ts";
import { checkSite } from "../scripts/check-online.ts";
import { candidates, deck, failure, KEY, ok, PROJECT, readJson, reply, respond } from "./helpers.ts";
import { APPROVED, numberFrom, pretendHost, SITE } from "./online-helpers.ts";

const NOON = Date.parse("2026-12-27T12:00:00+05:30");
function clock(t: TestContext, at = NOON) {
  const time = { now: at };
  t.mock.method(Date, "now", () => time.now);
  return time;
}
const errorOf = async (response: Response) => (await response.json()).error;
const everyone = (count: number) => Array.from({ length: count }, (_, i) => `198.51.100.${i + 1}`);
const ONE = reservationMicroInr(Buffer.byteLength(buildBeliefRequest(["one"], candidates)));

// ---- Dot's four faults ----

const micro = (tokens: number) => costMicroInr(tokens);
test("a ticket that was used before is never let through again, forgotten, finished or under way", async (t) => {
  clock(t);
  const host = pretendHost();
  const reserve = { do: "reserve", call: { call: "decide", body_bytes: 3_000 }, visitor: "a" } as const;
  const [late, ticket] = [await numberFrom(host), await numberFrom(host)];
  await host.tell({ do: "forget", ticket: late });
  assert.equal(await host.tell({ ...reserve, ticket: late }), "closed"); // it came after it was given up
  assert.equal(await host.tell({ ...reserve, ticket }), "ok");
  assert.equal(await host.tell({ ...reserve, ticket }), "closed");
  assert.equal(await host.tell({ do: "settle", ticket, tokens: 600 }), "ok");
  assert.equal(await host.tell({ ...reserve, ticket }), "closed");
  assert.deepEqual([host.state().attempts, host.state().microInr], [1, micro(600)]);
});
test("chance has no say in it: with the same draw every time, each visitor still has an attempt of their own", async (t) => {
  clock(t);
  t.mock.method(crypto, "getRandomValues", (numbers: Uint32Array) => numbers.fill(7));
  const host = pretendHost();
  assert.deepEqual([(await host.ask(["one"])).status, (await host.ask(["two"], "198.51.100.1")).status], [200, 200]);
  const other = pretendHost({}, async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done)); return ok(reply("stack", 0.9)); });
  const both = await Promise.all([other.ask(["one"]), other.ask(["two"], "198.51.100.1")]);
  assert.equal(both.some((a) => a.status === 200), true);
  for (const { sent, state } of [host, other]) assert.deepEqual([state().attempts, state().microInr], [sent.length, sent.length * micro(600)]);
});
for (const lost of [["refuse"], ["refuse", "lose"], ["refuse", "lose", "keep", "settle"]]) {
  test(`a refused key closes it for everybody even if these messages get lost: ${lost.join(", ")}`, async (t) => {
    const time = clock(t);
    const host = pretendHost({}, (_, n) => (n === 1 ? failure(403) : ok(reply("stack", 0.9))));
    host.trouble = (message) => (lost.includes(message.do) ? "never arrives" : "none");
    assert.equal(await errorOf(await host.ask()), "closed");
    host.restart();
    assert.notEqual((await host.ask(["one"], "198.51.100.1")).status, 200);
    time.now += 31_000;
    assert.deepEqual([await host.isOpen(), await errorOf(await host.ask(["one"], "198.51.100.2")), host.sent.length], [false, "closed", 1]);
    time.now += 86_400_000;
    assert.equal(await host.isOpen(), false);
  });
}
test("a refusal and its closing are written together or not at all", async (t) => {
  clock(t);
  const host = pretendHost({}, () => failure(403));
  await host.ask();
  assert.deepEqual([host.messages.map((m) => m.do), host.state().stopped?.because, host.state().waiting], [["number", "reserve", "refuse"], "refused", {}]);
  const broken = pretendHost({}, () => { broken.brokenDisk = true; return failure(403); });
  await broken.ask();
  broken.brokenDisk = false;
  assert.deepEqual([broken.state().stopped, Object.keys(broken.state().waiting).length], [null, 1]); // still open, so it lets nobody through
  assert.equal((await broken.ask(["one"], "198.51.100.1")).status, 429);
  assert.equal(broken.sent.length, 1);
});
test("a disk that breaks between two writes leaves neither of them", async (t) => {
  clock(t);
  for (const behave of [() => failure(403), () => ok(reply("stack", 0.9, { tokens: 67_891 }))]) {
    const host = pretendHost({}, () => { host.writesLeft = 1; return behave(); });
    const before = () => [...host.saved].filter(([name]) => name.startsWith("attempt:")).map(([, attempt]) => (attempt as { outcome: string | null }).outcome);
    assert.equal(await errorOf(await host.ask()), "closed");
    host.writesLeft = Infinity;
    assert.deepEqual([before(), host.state().stopped, Object.keys(host.state().waiting).length], [[null], null, 1]);
    assert.equal(await errorOf(await host.ask(["one"], "198.51.100.1")), "busy"); // nobody gets a turn
    assert.equal(host.sent.length, 1);
  }
});
test("a lost outcome of an attempt that isn't on record, or ended otherwise, closes it too", async (t) => {
  clock(t);
  const host = pretendHost();
  assert.equal(await host.tell({ do: "lose", about: { do: "settle", ticket: 77, tokens: 600 } }), "closed");
  assert.deepEqual([await host.isOpen(), host.state().stopped?.because, host.state().attempts], [false, "lost", 1]);
  const other = pretendHost();
  const ticket = await numberFrom(other);
  await other.tell({ do: "reserve", ticket, call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  await other.tell({ do: "settle", ticket, tokens: 600 });
  assert.equal(await other.tell({ do: "lose", about: { do: "settle", ticket, tokens: 900 } }), "closed");
  assert.deepEqual([await other.isOpen(), other.state().microInr], [false, micro(900)]); // the higher of the two
});
test("while the last attempt is under way, the others hear that the limit is reached, not that she is busy", async (t) => {
  const time = clock(t);
  const host = pretendHost({ APPROVED_ONLINE_ATTEMPTS: "2", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "2" });
  await host.ask();
  time.now += 86_400_000; // so that it is the total that is reached, and not the day
  host.messages.length = 0;
  await host.tell({ do: "reserve", ticket: await numberFrom(host), call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  assert.deepEqual([await errorOf(await host.ask()), await host.isOpen()], ["used_up", false]);
  assert.deepEqual(host.messages.map((m) => m.do), ["number", "reserve", "look"]);
});
for (const lost of [["settle"], ["settle", "lose"]]) {
  test(`a cost far above its reservation that can't be told lets nobody else through. Lost: ${lost.join(", ")}`, async (t) => {
    const time = clock(t);
    const host = pretendHost({}, () => ok(reply("stack", 0.9, { tokens: 67_891 })));
    host.trouble = (message) => (lost.includes(message.do) ? "never arrives" : "none");
    assert.equal(await errorOf(await host.ask()), "closed");
    const isTold = !lost.includes("lose");
    assert.equal(await host.isOpen(), !isTold); // if not even the warning arrives, it shows after 30 seconds
    host.restart();
    assert.notEqual((await host.ask(["one"], "198.51.100.1")).status, 200);
    assert.equal(host.sent.length, 1);
    assert.equal(host.state().microInr, isTold ? micro(67_891) : ONE);
    time.now += 31_000;
    assert.deepEqual([await host.isOpen(), host.sent.length], [false, 1]);
    host.trouble = () => "none";
    host.restart({ ONLINE_OPENING: "second" });
    assert.deepEqual([(await host.ask()).status, host.sent.length], [200, 2]);
    assert.equal(host.state().attempts, 2);
  });
}
test("an outcome that did arrive, though nobody heard so, closes nothing", async (t) => {
  clock(t);
  const host = pretendHost();
  host.trouble = (message) => (message.do === "settle" ? "answer is lost" : "none");
  assert.equal((await host.ask()).status, 200);
  assert.deepEqual([await host.isOpen(), host.state().stopped, host.state().microInr], [true, null, micro(600)]);
});
test("too much input is refused without reading it all, whether or not it says how much it is", async (t) => {
  clock(t);
  const host = pretendHost();
  const send = async (says: Record<string, string>) => {
    let read = 0;
    let isLetGo = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        read += 1_024;
        if (read > 1_048_576) return controller.close();
        controller.enqueue(new Uint8Array(1_024).fill(65));
      },
      cancel: () => void (isLetGo = true),
    });
    const { status } = await host.call(new Request(`${SITE}/api/believe`, { method: "POST", headers: { origin: SITE, "content-type": "application/json", ...says }, body, duplex: "half" } as RequestInit));
    return { status, read, isLetGo };
  };
  const unsaid = await send({});
  assert.ok(unsaid.status === 413 && unsaid.read <= 8_000 + 3 * 1_024 && unsaid.isLetGo, JSON.stringify(unsaid));
  const said = await send({ "content-length": "1048576" });
  assert.ok(said.status === 413 && said.read <= 2_048, JSON.stringify(said));
  const lying = await send({ "content-length": "10" });
  assert.ok(lying.status === 413 && lying.read <= 8_000 + 3 * 1_024, JSON.stringify(lying));
  assert.deepEqual([host.sent.length, host.messages.length], [0, 0]);
});
test("one request at a time for everybody: the others wait their turn", async (t) => {
  clock(t);
  let atOnce = 0;
  let most = 0;
  const host = pretendHost({}, async () => {
    most = Math.max(most, ++atOnce);
    await new Promise((done) => setImmediate(done));
    atOnce--;
    return ok(reply("stack", 0.9));
  });
  const answers = await Promise.all([...everyone(3), "203.0.113.7", "203.0.113.7", "203.0.113.7"].map((visitor) => host.ask(["one"], visitor)));
  assert.deepEqual([answers.map((a) => a.status), most], [Array(6).fill(200), 1]);
});
test("whoever waits too long hears that she is busy, and nothing of theirs is reserved", async (t) => {
  clock(t);
  const host = pretendHost();
  await host.tell({ do: "reserve", ticket: await numberFrom(host), call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  assert.equal(await errorOf(await host.ask()), "busy");
  assert.deepEqual([host.state().attempts, host.sent.length], [1, 0]);
  assert.ok(host.messages.length > 5 && host.messages.length < 15); // it asks again now and then, not all the time
});

// ---- The limit holds ----

test("50 visitors at once and attempts left for 10: no more than 10 are sent", async (t) => {
  clock(t);
  const host = pretendHost({ APPROVED_ONLINE_ATTEMPTS: "10", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "10" });
  const answers = await Promise.all(everyone(50).map((visitor) => host.ask(["one"], visitor)));
  assert.equal(host.sent.length, 10);
  assert.deepEqual([200, 503].map((status) => answers.filter((a) => a.status === status).length), [10, 40]);
  assert.deepEqual(host.state().waiting, {});
  assert.equal(host.state().attempts, 10);
  assert.equal(await host.isOpen(), false);
});
test("50 visitors at once and money for 10: no more than 10 are sent, even if each uses all that was reserved", async (t) => {
  clock(t);
  const budget = ONE * 10;
  const all = ONE / 5; // tokens that cost exactly the reservation
  assert.equal(costMicroInr(all), ONE);
  const host = pretendHost({ APPROVED_ONLINE_BUDGET_INR: String(budget / MICRO_INR) }, () => ok(reply("stack", 0.9, { tokens: all })));
  await Promise.all(everyone(50).map((visitor) => host.ask(["one"], visitor)));
  for (const visitor of everyone(50)) await host.ask(["one"], visitor);
  assert.equal(host.sent.length, 10);
  assert.equal(host.state().microInr, budget);
});
test("the budget is never passed at any moment, whatever the order of messages and answers", async (t) => {
  const time = clock(t);
  const budget = ONE * 4;
  let highest = 0;
  const host = pretendHost({ APPROVED_ONLINE_BUDGET_INR: String(budget / MICRO_INR) }, async (_, n) => {
    highest = Math.max(highest, host.state().microInr);
    for (let i = 0; i < n % 5; i++) await new Promise((done) => setImmediate(done));
    return n % 7 === 0 ? failure(500) : ok(reply("stack", 0.9, { tokens: 100 + n * 10 }));
  });
  for (let wave = 0; wave < 12; wave++) {
    await Promise.all(everyone(12).map((visitor) => host.ask(["one"], visitor)));
    time.now += 61_000;
  }
  assert.ok(highest <= budget && host.state().microInr <= budget, `${highest} of ${budget}`);
  assert.ok(host.sent.length > 4); // recording the real cost frees what was not used
  assert.deepEqual(host.state().waiting, {});
});
test("retries are attempts too", async (t) => {
  clock(t);
  const host = pretendHost({ APPROVED_ONLINE_ATTEMPTS: "1", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "1" }, () => failure(503));
  assert.equal(await errorOf(await host.ask()), "used_up");
  assert.equal(host.sent.length, 1);
});
test("a restart, a new opening or a new day never sets the total back", async (t) => {
  const time = clock(t);
  const host = pretendHost({ APPROVED_ONLINE_ATTEMPTS: "3", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "3" });
  await host.ask();
  host.restart();
  await host.ask();
  host.restart({ ONLINE_OPENING: "second" });
  time.now += 86_400_000;
  await host.ask();
  assert.equal(await errorOf(await host.ask()), "used_up");
  assert.deepEqual([host.sent.length, host.state().attempts], [3, 3]);
});
test("a day in India has its own limit, and the next day starts at midnight there", async (t) => {
  const time = clock(t, Date.parse("2026-12-27T23:58:00+05:30"));
  const host = pretendHost({ APPROVED_ONLINE_ATTEMPTS_PER_DAY: "2" });
  assert.deepEqual([(await host.ask()).status, (await host.ask()).status, await errorOf(await host.ask())], [200, 200, "used_up"]);
  assert.equal(await host.isOpen(), false);
  time.now = Date.parse("2026-12-28T00:00:01+05:30");
  assert.equal(await host.isOpen(), true);
  assert.equal((await host.ask()).status, 200);
  assert.deepEqual([host.state().today, host.state().attempts], [1, 3]);
});
test("everybody together gets so many a minute", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  const answers: Response[] = [];
  for (const visitor of everyone(PLAY_ATTEMPTS_PER_MINUTE + 5)) answers.push(await host.ask(["one"], visitor));
  assert.equal(answers.filter((a) => a.status === 429).length, 5);
  assert.equal(await host.isOpen(), true); // busy is not closed
  time.now += 60_001;
  assert.equal((await host.ask()).status, 200);
});
test("one visitor gets so many a minute and an hour, and the others play on", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  let answered = 0;
  while ((await host.ask()).status === 200) answered++;
  assert.equal(answered, PLAYER_QUESTIONS_PER_MINUTE);
  assert.equal((await host.ask(["one"], "198.51.100.1")).status, 200);
  for (let minute = 0; minute < 10; minute++) {
    time.now += 61_000;
    for (let i = 0; i < PLAYER_QUESTIONS_PER_MINUTE && (await host.ask()).status === 200; i++) answered++;
  }
  assert.equal(answered, VISITOR_QUESTIONS_PER_HOUR);
  assert.equal(await errorOf(await host.ask()), "busy");
  time.now += 3_600_000;
  assert.equal((await host.ask()).status, 200);
});
test("one home counts as one visitor", () => {
  assert.equal(visitorOf("2001:db8:1:2:aaaa::1"), visitorOf("2001:0db8:1:2:bbbb:0:0:9"));
  assert.notEqual(visitorOf("2001:db8:1:2::1"), visitorOf("2001:db8:1:3::1"));
  assert.equal(visitorOf("2001:db8::1"), "2001:db8:0:0");
  assert.equal(visitorOf("203.0.113.7"), "203.0.113.7");
  assert.equal(visitorOf(null), "unknown");
});

// ---- What closes it, and what opens it again ----

for (const [what, behave] of [
  ["a refused key", () => failure(403)],
  ["no credit", () => failure(402)],
  ["no seat budget", () => failure(429, "seat_budget_exhausted_error")],
] as [string, () => Response][]) {
  test(`${what} closes live play for every visitor, also after a restart, until the owner opens it anew`, async (t) => {
    clock(t);
    let isWell = false;
    const host = pretendHost({}, () => (isWell ? ok(reply("stack", 0.9)) : behave()));
    assert.equal(await errorOf(await host.ask()), "closed");
    isWell = true;
    host.restart();
    assert.equal(await errorOf(await host.ask(["one"], "198.51.100.1")), "closed");
    assert.deepEqual([host.sent.length, await host.isOpen()], [1, false]);
    assert.ok(host.reports.some((r) => r.includes("Sarvam refused the key")));
    host.restart({ ONLINE_OPENING: "after-a-look" });
    assert.equal((await host.ask()).status, 200);
    assert.equal(host.state().attempts, 2);
  });
}
test("a reply that cost more than was reserved closes live play, and its real cost counts", async (t) => {
  clock(t);
  const host = pretendHost({}, () => ok(reply("stack", 0.9, { tokens: 100_000 })));
  await host.ask();
  assert.deepEqual([host.state().microInr, host.state().stopped?.because], [costMicroInr(100_000), "overrun"]);
  assert.equal(await errorOf(await host.ask()), "closed");
  assert.equal(host.sent.length, 1);
});
test("an attempt without an outcome closes live play after half a minute, and counts in full for ever", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  assert.equal(await host.tell({ do: "reserve", ticket: await numberFrom(host), call: { call: "decide", body_bytes: 3_000 }, visitor: "a" }), "ok");
  assert.equal(await host.isOpen(), true); // it may still be under way
  time.now += 30_000;
  assert.deepEqual([await host.isOpen(), await errorOf(await host.ask())], [false, "closed"]);
  host.restart({ ONLINE_OPENING: "second" });
  assert.equal((await host.ask()).status, 200);
  assert.equal(host.state().microInr, reservationMicroInr(3_000) + costMicroInr(600));
  assert.equal(host.sent.length, 1);
});
test("an outcome that arrives late after all opens it again", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  const ticket = await numberFrom(host);
  await host.tell({ do: "reserve", ticket, call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  time.now += 40_000;
  assert.equal(await host.isOpen(), false);
  assert.equal(await host.tell({ do: "settle", ticket, tokens: 600 }), "ok");
  assert.deepEqual([await host.isOpen(), host.state().microInr], [true, costMicroInr(600)]);
});
test("an answer whose cost can't be written down is not shown", async (t) => {
  clock(t);
  const host = pretendHost();
  host.trouble = (message) => (message.do === "settle" ? "never arrives" : "none");
  assert.equal(await errorOf(await host.ask()), "closed");
  assert.ok(host.reports.some((r) => r.includes("could not be written down (600 tokens)")));
  assert.deepEqual([await host.isOpen(), host.state().stopped?.because, host.state().microInr], [false, "lost", ONE]); // the full reservation counts
});
test("a visitor who leaves while she is thinking doesn't lose the outcome", async (t) => {
  clock(t);
  let letGo = () => {};
  const host = pretendHost({}, async () => { await new Promise<void>((done) => (letGo = done)); return ok(reply("stack", 0.9)); });
  void host.ask();
  while (host.sent.length === 0) await new Promise((done) => setImmediate(done));
  assert.equal(host.afterwards.length, 1); // the host was told to finish this whoever is still there
  letGo();
  await host.afterwards[0];
  assert.deepEqual([host.state().waiting, host.state().microInr], [{}, costMicroInr(600)]);
});

// ---- The way to the counter breaks ----

test("without the counter nothing is sent, and the page hears that it is closed", async (t) => {
  clock(t);
  const host = pretendHost();
  host.trouble = () => "never arrives";
  assert.deepEqual([await host.isOpen(), await errorOf(await host.ask()), host.sent.length], [false, "closed", 0]);
});
test("a reservation whose answer got lost is not sent. It counts, but it doesn't close the game", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  host.trouble = (message) => (message.do === "reserve" ? "answer is lost" : "none");
  assert.equal(await errorOf(await host.ask()), "closed");
  assert.deepEqual([host.sent.length, host.state().attempts, host.state().microInr, host.state().waiting], [0, 1, ONE, {}]);
  host.trouble = () => "none";
  time.now += 60_000;
  assert.equal(await host.isOpen(), true);
});
test("a reservation that arrives after it was given up counts for nothing", async (t) => {
  const time = clock(t);
  const host = pretendHost();
  const ticket = await numberFrom(host);
  await host.tell({ do: "forget", ticket });
  await host.tell({ do: "reserve", ticket, call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  time.now += 60_000;
  assert.equal(await host.isOpen(), true);
  assert.equal(host.state(), undefined);
});
test("an outcome that arrives twice counts once. A reservation that arrives twice counts once and isn't sent", async (t) => {
  clock(t);
  const host = pretendHost();
  host.trouble = (message) => (message.do === "reserve" ? "none" : "arrives twice");
  assert.equal((await host.ask()).status, 200);
  assert.deepEqual([host.state().attempts, host.state().microInr, host.state().waiting], [1, costMicroInr(600), {}]);
  host.trouble = () => "arrives twice"; // Cloudflare says it never does this
  assert.deepEqual([await errorOf(await host.ask()), host.sent.length, host.state().attempts], ["closed", 1, 2]);
});
test("an outcome is reported again if the first try got lost, before or after it arrived", async (t) => {
  clock(t);
  for (const trouble of ["never arrives", "answer is lost"] as const) {
    const host = pretendHost();
    let left = 2;
    host.trouble = (message) => (message.do === "settle" && left-- > 0 ? trouble : "none");
    assert.equal((await host.ask()).status, 200);
    assert.deepEqual([host.state().microInr, host.state().waiting], [costMicroInr(600), {}]);
  }
});
test("one attempt can't get two different outcomes. A second one closes live play, and a lower amount changes nothing", async (t) => {
  clock(t);
  const host = pretendHost();
  const ticket = await numberFrom(host);
  await host.tell({ do: "reserve", ticket, call: { call: "decide", body_bytes: 3_000 }, visitor: "a" });
  assert.equal(await host.tell({ do: "settle", ticket, tokens: 600 }), "ok");
  assert.equal(await host.isOpen(), true);
  assert.equal(await host.tell({ do: "settle", ticket, tokens: 1 }), "closed");
  assert.deepEqual([host.state().microInr, host.state().attempts, await host.isOpen()], [costMicroInr(600), 1, false]);
});
test("if it can't write, it reserves nothing. If what it finds is not whole, it stays shut", async (t) => {
  clock(t);
  const host = pretendHost();
  await host.ask();
  const before = structuredClone(host.state());
  host.brokenDisk = true;
  assert.equal(await errorOf(await host.ask()), "closed");
  host.brokenDisk = false;
  assert.deepEqual([host.sent.length, host.state()], [1, before]);
  host.saved.set("state", { ...before, microInr: -5 });
  assert.deepEqual([await host.isOpen(), await errorOf(await host.ask()), host.sent.length], [false, "closed", 1]);
});

// ---- Only with the owner's word ----

test("the owner's settings open it", () => {
  const { approval, problems } = checkOnline(APPROVED, deck, NOON);
  assert.deepEqual(problems, []);
  assert.deepEqual(approval, { key: KEY, approved: { opening: "first", attempts: 3_000, perDay: 3_000, budgetMicroInr: 10_000_000 } });
  assert.equal(ONLINE_MAX_BUDGET_INR, PLAY_MAX_BUDGET_INR); // the money limit was not raised for this
});
for (const [what, change] of [
  ["no key", { SARVAM_API_KEY: undefined }],
  ["a key with a space", { SARVAM_API_KEY: "a b" }],
  ["no opening", { ONLINE_OPENING: "" }],
  ["no attempts", { APPROVED_ONLINE_ATTEMPTS: "" }],
  ["too many attempts", { APPROVED_ONLINE_ATTEMPTS: String(ONLINE_MAX_ATTEMPTS + 1) }],
  ["attempts in another notation", { APPROVED_ONLINE_ATTEMPTS: "1e3" }],
  ["no limit for a day", { APPROVED_ONLINE_ATTEMPTS_PER_DAY: "0" }],
  ["more for a day than in total", { APPROVED_ONLINE_ATTEMPTS: "10", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "11" }],
  ["no budget", { APPROVED_ONLINE_BUDGET_INR: undefined }],
  ["a budget over the most allowed", { APPROVED_ONLINE_BUDGET_INR: "10.01" }],
  ["the approval for this computer", { APPROVED_ONLINE_BUDGET_INR: undefined, APPROVED_PLAY_BUDGET_INR: "10" }],
  ["data settings not checked", { ONLINE_DATA_SETTINGS_CHECKED: "" }],
  ["data settings checked tomorrow", { ONLINE_DATA_SETTINGS_CHECKED: "2026-12-28" }],
] as [string, object][]) {
  test(`it stays closed and sends nothing: ${what}`, async (t) => {
    clock(t);
    const host = pretendHost(change);
    assert.deepEqual([await host.isOpen(), await errorOf(await host.ask()), host.sent.length], [false, "closed", 0]);
    assert.equal(await host.tell({ do: "reserve", ticket: await numberFrom(host), call: { call: "decide", body_bytes: 3_000 }, visitor: "a" }), "closed");
    assert.ok(host.reports.length > 0 && !host.reports.join().includes(KEY));
  });
}

// ---- What goes where ----

test("Sarvam gets the same request as from this computer, and nothing about the visitor", async (t) => {
  clock(t);
  const host = pretendHost();
  const answer = await host.ask(["one", "two"]);
  assert.deepEqual(Object.keys(await answer.json()), ["source", "probabilities"]);
  assert.equal(host.sent[0], buildBeliefRequest(["one", "two"], candidates));
  assert.deepEqual(host.headers[0], { "api-subscription-key": KEY, "content-type": "application/json" });
  for (const [name, value] of Object.entries(headersFor(false))) assert.equal(answer.headers.get(name), value);
});
test("nothing that is kept, reported or returned holds a line, the key or an address", async (t) => {
  clock(t);
  let n = 0;
  const host = pretendHost({}, () => [ok(reply("stack", 0.9)), failure(500), respond(200, "{}"), failure(403)][n++]);
  const LINE = "a pile of plates";
  const returned: string[] = [];
  for (let i = 0; i < 4; i++) returned.push(await (await host.ask([LINE], "203.0.113.7")).text());
  const kept = JSON.stringify([...host.saved]) + host.reports.join() + returned.join();
  for (const secret of [LINE, KEY, "203.0.113"]) assert.ok(!kept.includes(secret), secret);
  assert.ok(!JSON.stringify(host.messages).includes(LINE) && !JSON.stringify(host.messages).includes(KEY));
});
test("only the page itself may ask, and only these two things", async (t) => {
  clock(t);
  const host = pretendHost();
  const status = async (path: string, how: RequestInit = {}) => (await host.call(new Request(`${SITE}${path}`, how))).status;
  assert.equal((await host.ask(["one"], "a", { origin: "https://example.com" })).status, 403);
  assert.equal((await host.ask(["one"], "a", { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await host.ask(["one"], "a", { "content-type": "text/plain" })).status, 415);
  assert.equal((await host.ask([])).status, 400);
  assert.equal(await status("/api/believe"), 405);
  assert.equal(await status("/api/open", { method: "POST" }), 405);
  assert.equal(await status("/api/hear", { method: "POST" }), 404); // speech has no approval
  assert.equal(await status("/anything"), 404);
  assert.deepEqual([host.sent.length, host.messages.length], [0, 0]); // none of it reached the counter
  host.restart({ SARVAM_API_KEY: undefined });
  assert.deepEqual([await status("/anything"), await status("/api/hear", { method: "POST" })], [404, 404]); // closed or not
});
test("only one file reaches the network, only the gate and the site handle the key", () => {
  const folder = join(PROJECT, "src", "online");
  const holding = (what: RegExp) => readdirSync(folder).filter((f) => what.test(readFileSync(join(folder, f), "utf8"))).sort();
  assert.deepEqual(holding(/(?<![\w.#]|async )fetch\(/), ["worker.ts"]);
  assert.deepEqual(holding(/SARVAM_API_KEY/), ["gate.ts"]);
  assert.deepEqual(holding(/\.key\b/), ["site.ts"]);
  assert.deepEqual(holding(/process\.|localStorage|cookie/), []);
});

// ---- What the host gets ----

test("the Worker needs no module of Node's, and exports what the host looks for", () => {
  const seen = new Set<string>();
  const outside: string[] = [];
  (function walk(path: string) {
    if (seen.has(path) || path.endsWith(".json")) return;
    seen.add(path);
    for (const [, , from] of readFileSync(path, "utf8").matchAll(/^(import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm)) {
      if (from.startsWith(".")) walk(join(dirname(path), from));
      else outside.push(from);
    }
  })(join(PROJECT, "src", "online", "worker.ts"));
  assert.ok(seen.size > 10);
  assert.deepEqual(outside, []);
  assert.deepEqual(Object.keys(worker).sort(), ["SpendingCounter", "default"]);
});
test("the host's settings fit the code, hold no key, and approve exactly what the owner approved", () => {
  const text = readFileSync(join(PROJECT, "wrangler.jsonc"), "utf8");
  const settings = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  assert.ok(existsSync(join(PROJECT, settings.main)));
  assert.deepEqual(settings.assets, { directory: "dist/online", run_worker_first: ["/api/*"] });
  const [binding] = settings.durable_objects.bindings;
  assert.ok(binding.class_name in worker && binding.name === "COUNTER");
  assert.deepEqual(settings.migrations, [{ tag: "v1", new_sqlite_classes: [binding.class_name] }]);
  assert.ok(settings.compatibility_date >= "2026-12-22"); // from here on `redirect: "error"` works
  assert.ok(!("SARVAM_API_KEY" in settings.vars));
  assert.deepEqual(Object.keys(settings.vars).sort(), Object.keys(APPROVED).filter((name) => name !== "SARVAM_API_KEY").sort());
  assert.equal(checkOnline(settings.vars, deck, Date.now()).approval, null); // closed without the key
  const checked = settings.vars.ONLINE_DATA_SETTINGS_CHECKED;
  if (checked === "") assert.equal(checkOnline({ ...settings.vars, SARVAM_API_KEY: KEY }, deck, Date.now()).problems.length, 1); // and without the owner's look at the data settings
  const { approval } = checkOnline({ ...settings.vars, SARVAM_API_KEY: KEY, ONLINE_DATA_SETTINGS_CHECKED: checked || "2026-12-25" }, deck, Date.now());
  assert.deepEqual(approval?.approved, { opening: "2026-12-28", attempts: 2_000, perDay: 600, budgetMicroInr: 10_000_000 });
});
const files = onlineFiles(PROJECT);
test("the page the host serves is complete: every script and style it asks for is there, as JavaScript", () => {
  const page = files.get("index.html")!;
  for (const [, path] of page.matchAll(/(?:src|href)="\/([^"?][^"]*)"/g)) assert.ok(files.has(path), path);
  let imports = 0;
  for (const [path, content] of files) {
    if (!path.endsWith(".js")) continue;
    const code = String(content);
    assert.doesNotMatch(code, /\.ts"/, path);
    for (const [, from] of code.matchAll(/\bfrom\s*"(\.{1,2}\/[^"]+)"/g)) {
      imports++;
      assert.ok(files.has(posix.join(posix.dirname(path), from)), `${path} asks for ${from}`);
    }
  }
  assert.ok(imports > 30);
  assert.equal([...files.keys()].filter((path) => path.endsWith(".js")).length, CLIENT_FILES.length);
});
test("the host sends the same protective headers, and the saved round without a server", () => {
  const { "cache-control": _, ...headers } = headersFor(false);
  assert.equal(files.get("_headers"), `/*\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`).join("")}`);
  const game = JSON.parse(files.get("game.json")!);
  assert.deepEqual([game.source, game.microphone, game.open, game.deck.length], ["live", false, "ask", 12]);
  assert.deepEqual(game.replay.steps.map((s: { line: string }) => s.line), readJson(join(PROJECT, "fixtures", "recorded-round.json")).lines);
});
test("nothing private is among the files for the host", () => {
  const all = [...files.values()].join("\n");
  for (const secret of [/api-subscription-key/, /SARVAM_API_KEY/, /owner-explanations/, /C:\\\\?Users/]) assert.doesNotMatch(all, secret);
  assert.deepEqual([...files.keys()].filter((path) => !/^(index\.html|icon\.svg|style\.css|game\.json|_headers|src\/(client|core|learn)\/\w+\.js|src\/settings\.js|words\/(hi|bn|ta|te|mr|gu|kn|ml|pa|or)\.json|voice\/[a-z]+(_[a-z]+)*(\.[a-z]+(_[a-z]+)*)?\.mp3)$/.test(path)), []);
});

// ---- Looking at the public site ----

const plain = new Map(files);
async function visit(change: { expected?: "closed" | "open"; settings?: object; swapped?: string; bare?: boolean } = {}) {
  const host = pretendHost(change.settings ?? {});
  const headers = Object.fromEntries(plain.get("_headers")!.split("\n").slice(1).filter(Boolean).map((line) => line.trim().split(/: (.*)/s).slice(0, 2)));
  const asked: string[] = [];
  const results = await checkSite(SITE, files, (async (url: string, how: RequestInit = {}) => {
    const { pathname } = new URL(url);
    asked.push(`${how.method ?? "GET"} ${pathname}`);
    if (pathname.startsWith("/api/")) return host.call(new Request(url, how));
    const name = pathname === "/" ? "index.html" : pathname.slice(1);
    if (name === "_headers" || !plain.has(name)) return host.call(new Request(url, how));
    const type = name.endsWith(".js") ? "text/javascript" : "text/plain";
    return new Response(name === change.swapped ? "something else" : plain.get(name)!, { headers: { ...(change.bare ? {} : headers), "content-type": type } });
  }) as unknown as typeof fetch, change.expected);
  return { host, asked, failed: results.filter((r) => !r.passed).map((r) => r.check), results };
}
test("the check of the public site passes as committed, without a key, and asks Sarvam nothing", async (t) => {
  clock(t);
  const { host, asked, failed, results } = await visit({ settings: Object.fromEntries(Object.keys(APPROVED).map((name) => [name, undefined])) });
  assert.deepEqual([failed, results.length, host.sent.length], [[], 6, 0]);
  assert.ok(asked.includes("POST /api/believe"));
});
test("once live play is approved, the same check wants it open, and still asks for no guess", async (t) => {
  clock(t);
  const open = await visit({ expected: "open" });
  assert.deepEqual([open.failed, open.host.sent.length, open.asked.includes("POST /api/believe")], [[], 0, false]);
  assert.deepEqual((await visit({ expected: "open", settings: { SARVAM_API_KEY: undefined } })).failed, ["live play is open"]);
});
test("it notices another file, missing headers and an open game, and never asks for a guess then", async (t) => {
  clock(t);
  const closed = { SARVAM_API_KEY: undefined };
  assert.deepEqual((await visit({ settings: closed, swapped: "src/client/app.js" })).failed, [`all ${files.size - 1} files are the approved ones`]);
  assert.deepEqual((await visit({ settings: closed, bare: true })).failed, ["every file has the protective headers"]);
  const open = await visit();
  assert.deepEqual([open.failed, open.host.sent.length, open.asked.filter((a) => a.startsWith("POST"))], [["live play is closed"], 0, []]);
});
test("the list of files on record is the one that is built", () => {
  assert.equal(readFileSync(join(PROJECT, "evidence", "wrong-line", "inventory.txt"), "utf8"), inventory(files));
});
