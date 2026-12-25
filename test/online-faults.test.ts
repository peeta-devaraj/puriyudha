// Several faults at once. Whatever gets lost, is late, comes twice or is started anew: one
// request at a time, and nobody's is sent while the outcome of another one is missing.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { costMicroInr } from "../src/runner/limits.ts";
import type { Trouble } from "../scripts/pretend-host.ts";
import { failure, ok, reply } from "./helpers.ts";
import { numberFrom, pretendHost } from "./online-helpers.ts";

const NOON = Date.parse("2026-12-27T12:00:00+05:30");
function clock(t: TestContext) {
  const time = { now: NOON };
  t.mock.method(Date, "now", () => time.now);
  return time;
}
const tick = async (times = 1) => { for (let i = 0; i < times; i++) await new Promise((done) => setImmediate(done)); };

test("Dot's case: two visitors draw the same number, and the message of the second one gets lost", async (t) => {
  clock(t);
  let draws = 0;
  t.mock.method(crypto, "getRandomValues", (numbers: Uint32Array) => numbers.fill(++draws <= 2 ? 7 : 8));
  let release = () => {};
  const isReleased = new Promise<void>((done) => (release = done));
  const host = pretendHost({}, async (_, n) => { if (n === 1) await isReleased; return ok(reply("stack", 0.9, { tokens: n === 1 ? 67_891 : 600 })); });
  let reservations = 0;
  host.trouble = (message) => (message.do === "reserve" && ++reservations === 2 ? "never arrives" : "none");
  const first = host.ask(["one"], "198.51.100.41");
  while (host.sent.length === 0) await tick();
  assert.equal((await host.ask(["two"], "198.51.100.42")).status, 503);
  assert.equal(Object.keys(host.state().waiting).length, 1); // the first one is still under way
  assert.equal((await host.ask(["three"], "198.51.100.43")).status, 429);
  assert.equal(host.sent.length, 1);
  release();
  assert.equal((await first).status, 200); // it cost far more than was reserved. That is on record, so she may answer
  assert.deepEqual([host.state().stopped?.because, host.state().microInr, host.state().attempts], ["overrun", costMicroInr(67_891), 1]);
  assert.equal((await host.ask(["four"], "198.51.100.44")).status, 503);
  assert.equal(host.sent.length, 1);
});

// The same numbers every time, so that a failure can be repeated.
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}
const TROUBLES: Trouble[] = ["never arrives", "answer is lost", "arrives twice", "arrives late"];

test("800 mixed runs with four visitors and faults everywhere: one at a time, and no known cost is left out", async (t) => {
  const time = clock(t);
  let roll = dice(0);
  t.mock.method(crypto, "getRandomValues", (numbers: Uint32Array) => numbers.fill(Math.floor(roll() * 3))); // equal numbers are common, if anybody draws any
  let answered = 0;
  let troubles = 0;
  for (let run = 1; run <= 800; run++) {
    roll = dice(run);
    time.now = NOON;
    const share = [0.05, 0.2, 0.5][run % 3];
    let underWay = 0;
    let known = 0; // what the finished requests cost, as far as Sarvam said so
    let mustStop = false;
    const host = pretendHost({}, async () => {
      const { waiting, attempts, microInr } = host.state();
      underWay++;
      assert.ok(underWay === 1, `run ${run}: two requests at once`);
      assert.ok(!mustStop, `run ${run}: sent after a refused key or a cost above its reservation`);
      assert.equal(Object.keys(waiting).length, 1, `run ${run}: sent while another outcome is missing`);
      assert.ok(attempts >= host.sent.length && microInr >= known, `run ${run}: the record says less than was used`);
      if (roll() < 0.1) host.restart();
      await tick(Math.floor(roll() * 12));
      underWay--;
      const what = roll();
      if (what < 0.08) { mustStop = true; return failure(403); }
      if (what < 0.2) return failure(500);
      const tokens = what < 0.28 ? 67_891 : 600;
      known += costMicroInr(tokens);
      mustStop ||= tokens > 600;
      return ok(reply("stack", 0.9, { tokens }));
    });
    const broken: unknown[] = [];
    const behave = host.behave;
    host.behave = async (body, n) => { try { return await behave(body, n); } catch (error) { broken.push(error); throw error; } };
    host.trouble = () => (roll() < share ? (troubles++, TROUBLES[Math.floor(roll() * TROUBLES.length)]) : "none");
    const visits = [1, 2, 3, 4].map(async (n) => { await tick(Math.floor(roll() * 10)); return host.ask([`line ${n}`], `198.51.100.${n}`); });
    answered += (await Promise.all(visits)).filter((response) => response.status === 200).length;
    while (host.afterwards.length > 0) await host.afterwards.pop();
    if (broken.length > 0) throw broken[0];
    host.trouble = () => "none";
    host.restart();
    time.now += 31_000;
    const { attempts, microInr, waiting } = host.state() ?? { attempts: 0, microInr: 0, waiting: {} };
    assert.ok(attempts >= host.sent.length, `run ${run}: ${host.sent.length} sent, ${attempts} on record`);
    if (await host.isOpen()) assert.ok(microInr >= known && Object.keys(waiting).length === 0 && !mustStop, `run ${run}: open, though something is not on record`);
  }
  assert.ok(answered > 800 && troubles > 2_000, `${answered} answered, ${troubles} faults`); // it did try something
});

test("an outcome that doesn't fit the record closes live play, and the higher amount counts, in one step", async (t) => {
  clock(t);
  const call = { call: "decide", body_bytes: 3_000 } as const;
  const settle = (ticket: number) => ({ do: "settle", ticket, tokens: 67_891 }) as const;
  for (const isTold of ["settle", "lose"]) {
    const host = pretendHost();
    const ticket = await numberFrom(host);
    await host.tell({ do: "reserve", ticket, call, visitor: "a" });
    await host.tell({ do: "forget", ticket });
    assert.equal(await host.isOpen(), true);
    const message = isTold === "settle" ? settle(ticket) : ({ do: "lose", about: settle(ticket) } as const);
    host.writesLeft = 1;
    await assert.rejects(host.tell(message));
    host.writesLeft = Infinity;
    assert.deepEqual([host.state().stopped, host.state().microInr < costMicroInr(67_891)], [null, true]); // neither of the two
    assert.equal(await host.tell(message), "closed");
    const after = structuredClone(host.state());
    assert.deepEqual([after.microInr, after.attempts, after.stopped !== null, await host.isOpen()], [costMicroInr(67_891), 1, true, false]);
    assert.equal(await host.tell(message), "closed"); // said twice, counted once
    assert.deepEqual(host.state(), after);
  }
});

test("an outcome nobody reserved for still counts, and closes live play", async (t) => {
  clock(t);
  const host = pretendHost();
  assert.equal(await host.tell({ do: "settle", ticket: 77, tokens: 600 }), "closed");
  assert.deepEqual([host.state().microInr, host.state().attempts, await host.isOpen()], [costMicroInr(600), 1, false]);
});

test("no number is given out twice, also after a restart, and only numbers that were given out can reserve", async (t) => {
  clock(t);
  const host = pretendHost();
  const numbers: number[] = [];
  for (let i = 0; i < 2_500; i++) {
    if (i % 400 === 399) host.restart();
    numbers.push(await numberFrom(host));
  }
  assert.equal(new Set(numbers).size, 2_500);
  assert.ok(numbers.every(Number.isSafeInteger));
  const reserve = { do: "reserve", call: { call: "decide", body_bytes: 3_000 }, visitor: "a" } as const;
  for (const ticket of [1_000_000, -1, 1.5]) assert.equal(await host.tell({ ...reserve, ticket }), "closed");
  assert.equal(host.state(), undefined);
  host.brokenDisk = true;
  host.restart();
  await assert.rejects(host.tell({ do: "number" })); // not on record, so not given out
});

test("a visitor whose number got lost on the way simply gets another one", async (t) => {
  clock(t);
  const host = pretendHost();
  let asked = 0;
  host.trouble = (message) => (message.do === "number" && ++asked < 3 ? "answer is lost" : "none");
  assert.equal((await host.ask()).status, 200);
  assert.deepEqual([host.state().attempts, host.sent.length, await host.isOpen()], [1, 1, true]);
});

test("what is only late changes nothing: not a finished attempt, and not an opening the owner has made since", async (t) => {
  clock(t);
  const host = pretendHost();
  const call = { call: "decide", body_bytes: 3_000 } as const;
  const [finished, lost] = [await numberFrom(host), await numberFrom(host)];
  await host.tell({ do: "reserve", ticket: finished, call, visitor: "a" });
  await host.tell({ do: "settle", ticket: finished, tokens: 600 });
  const attempt = structuredClone(host.saved.get(`attempt:${finished}`));
  const before = structuredClone(host.state());
  await host.tell({ do: "forget", ticket: finished });
  assert.deepEqual([host.saved.get(`attempt:${finished}`), host.state()], [attempt, before]);

  const settle = { do: "settle", ticket: lost, tokens: 600 } as const;
  await host.tell({ do: "reserve", ticket: lost, call, visitor: "a" });
  await host.tell({ do: "lose", about: settle });
  assert.equal(await host.isOpen(), false);
  host.restart({ ONLINE_OPENING: "second" });
  assert.equal(await host.isOpen(), true);
  const reopened = structuredClone(host.state());
  assert.equal(await host.tell(settle), "closed"); // the same outcome, at last. It is on record already
  assert.deepEqual([await host.isOpen(), host.state()], [true, reopened]);
});
