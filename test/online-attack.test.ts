// An attack on the spending limits, on a host with a clock of its own. It loses messages,
// is slow, crashes and forgets what wasn't saved yet, and stops a question 30 seconds
// after its visitor left. Sarvam keeps its own bill here, and the bill is what counts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { createCounter } from "../src/online/counter.ts";
import type { Message, Reply, Store } from "../src/online/counter.ts";
import { checkOnline } from "../src/online/gate.ts";
import type { OnlineSettings } from "../src/online/gate.ts";
import { createSite } from "../src/online/site.ts";
import { costMicroInr } from "../src/runner/limits.ts";
import { deck, failure, ok, reply } from "./helpers.ts";
import { APPROVED, SITE } from "./online-helpers.ts";

const NOON = Date.parse("2026-12-30T12:00:00+05:30");
const HOST_PATIENCE_MS = 30_000; // Cloudflare: "up to 30 seconds after the response is sent or the client disconnects"
const COUNTER_PATIENCE_MS = 4_000; // site.ts gives up on one message after this

function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

// Time passes only when nothing else is left to do.
function clockwork(start: number) {
  const plans: { at: number; order: number; run: () => void }[] = [];
  let order = 0;
  const clock = {
    now: start,
    at: (at: number, run: () => void) => void plans.push({ at: Math.max(at, clock.now), order: order++, run }),
    sleep: (ms: number) => new Promise<void>((done) => clock.at(clock.now + ms, done)),
    async run() {
      for (;;) {
        for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done));
        if (plans.length === 0) return;
        plans.sort((a, b) => a.at - b.at || a.order - b.order);
        const next = plans.shift()!;
        clock.now = next.at;
        next.run();
      }
    },
  };
  return clock;
}

type World = {
  latency: () => number; // one message to the counter, one way
  isLost: () => boolean; // a message, or its answer
  crashes: () => boolean; // while the counter works on a message
  patience?: () => number; // how long the host lets a question go on after its visitor left
  sarvam: (n: number) => { after: number; response: Response | null; tokens: number }; // null: the connection breaks. The bill comes all the same
};

function attackedHost(settings: OnlineSettings, world: World, start = NOON) {
  const clock = clockwork(start);
  const env = { ...APPROVED, ...settings };
  let saved = new Map<string, unknown>(); // what the counter sees
  let safe = new Map<string, unknown>(); // what survives a crash
  let life = 0;
  const store: Store = {
    get: (key) => structuredClone(saved.get(key)),
    put: (key, value) => void saved.set(key, structuredClone(value)),
    together: (work) => { const before = new Map(saved); try { return work(); } catch (error) { saved = before; throw error; } },
  };
  const begin = () => createCounter(store, checkOnline(env, deck, clock.now).approval?.approved ?? null, () => clock.now);
  let counter = begin();
  const crash = () => { life++; saved = new Map(safe); counter = begin(); };

  const bill = { sent: 0, atOnce: 0, mostAtOnce: 0, microInr: 0, perDay: new Map<string, number>(), notOnRecord: 0 };
  const dayInIndia = () => new Date(clock.now + 19_800_000).toISOString().slice(0, 10);

  // As the host promises: no answer leaves before everything written until then is safe.
  const deliver = (message: Message) => new Promise<Reply>((done, fail) => {
    const born = life;
    let answer: Reply;
    try {
      answer = counter(message);
    } catch (error) {
      return void clock.at(clock.now + 1, () => fail(error));
    }
    if (world.crashes()) return void (crash(), fail(new Error("The counter was started anew")));
    const written = new Map(saved);
    clock.at(clock.now + 5, () => {
      if (born !== life) return fail(new Error("The counter was started anew"));
      safe = written;
      done(answer);
    });
  });

  // One visitor. `leavesAfter` is when they close the page, and 30 seconds later the host stops their question.
  async function visit(line: string, address: string, leavesAfter: number | null): Promise<number | "stopped"> {
    let isStopped = false;
    let stop = () => {};
    const stopped = new Promise<never>((_, fail) => (stop = () => { isStopped = true; fail(new Error("Stopped by the host")); }));
    stopped.catch(() => {});
    const never = new Promise<never>(() => {});
    if (leavesAfter !== null) clock.at(clock.now + leavesAfter + (world.patience?.() ?? HOST_PATIENCE_MS), () => stop());

    const COUNTER = {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: (_url: string, how: RequestInit) => {
          if (isStopped) return never;
          const message = JSON.parse(String(how.body)) as Message;
          const [there, back, isLostThere, isLostBack] = [world.latency(), world.latency(), world.isLost(), world.isLost()];
          return new Promise<Response>((done, fail) => {
            clock.at(clock.now + COUNTER_PATIENCE_MS, () => fail(new Error("Timed out")));
            if (isLostThere) return;
            clock.at(clock.now + there, () => {
              deliver(message).then((answer) => { if (!isLostBack) clock.at(clock.now + back, () => done(Response.json({ reply: answer }))); }, fail);
            });
          }).then((response) => (isStopped ? never : response), (error) => (isStopped ? never : Promise.reject(error)));
        },
      }),
    };
    const fetchImpl = (async () => {
      if (isStopped) return never;
      bill.sent++;
      bill.mostAtOnce = Math.max(bill.mostAtOnce, ++bill.atOnce);
      const { after, response, tokens } = world.sarvam(bill.sent);
      bill.microInr += costMicroInr(tokens); // whatever becomes of the answer
      bill.perDay.set(dayInIndia(), (bill.perDay.get(dayInIndia()) ?? 0) + 1);
      bill.notOnRecord = Math.max(bill.notOnRecord, bill.microInr - ((saved.get("state") as { microInr: number } | undefined)?.microInr ?? 0));
      const answered = new Promise<Response>((done, fail) => clock.at(clock.now + Math.min(after, 5_000), () => {
        bill.atOnce--;
        if (after > 5_000 || response === null) fail(new Error("No answer"));
        else done(response);
      }));
      return Promise.race([answered, stopped]);
    }) as unknown as typeof fetch;

    const site = createSite({ deck, fetchImpl, now: () => clock.now, sleep: (ms) => clock.sleep(ms).then(() => (isStopped ? never : undefined)) });
    const request = new Request(`${SITE}/api/believe`, { method: "POST", headers: { origin: SITE, "content-type": "application/json", "cf-connecting-ip": address }, body: JSON.stringify({ lines: [line] }) });
    const answered = site(request, { ...env, COUNTER }, { waitUntil: () => {} }).then((response) => response.status);
    answered.catch(() => {});
    return Promise.race([answered, stopped.catch(() => "stopped" as const)]);
  }

  return {
    clock, bill, visit, crash,
    ask: (message: Message) => counter(message),
    state: () => (saved.get("state") ?? { attempts: 0, microInr: 0, today: 0, waiting: {}, stopped: null }) as { attempts: number; microInr: number; today: number; waiting: object; stopped: { because: string } | null },
    set: (change: OnlineSettings) => { Object.assign(env, change); crash(); },
  };
}

const CALM: World = { latency: () => 40, isLost: () => false, crashes: () => false, sarvam: () => ({ after: 600, response: ok(reply("stack", 0.9, { tokens: 400 })), tokens: 400 }) };
const chance = (t: TestContext, seed: number) => { const roll = dice(seed); t.mock.method(Math, "random", roll); return roll; };

test("the simulated host works: calm visitors get their answers, and the bill is what the counter says", async (t) => {
  chance(t, 1);
  const host = attackedHost({}, CALM);
  const statuses = [host.visit("one", "198.51.100.1", null), host.visit("two", "198.51.100.2", null), host.visit("three", "198.51.100.3", null)];
  await host.clock.run();
  assert.deepEqual(await Promise.all(statuses), [200, 200, 200]);
  assert.deepEqual([host.bill.sent, host.bill.mostAtOnce, host.state().attempts, host.state().microInr], [3, 1, 3, host.bill.microInr]);
});

test("whatever happens, Sarvam's bill stays within the approved money, requests and requests a day", async (t) => {
  let sent = 0;
  let stopped = 0;
  let full = 0;
  for (let run = 1; run <= 400; run++) {
    const roll = chance(t, run);
    const trouble = [0, 0.03, 0.15][run % 3];
    const limits = { attempts: 3 + Math.floor(roll() * 8), perDay: 2 + Math.floor(roll() * 5), microInr: 15_000 + Math.floor(roll() * 60_000) };
    limits.perDay = Math.min(limits.perDay, limits.attempts);
    const host = attackedHost(
      { APPROVED_ONLINE_ATTEMPTS: String(limits.attempts), APPROVED_ONLINE_ATTEMPTS_PER_DAY: String(limits.perDay), APPROVED_ONLINE_BUDGET_INR: String(limits.microInr / 1_000_000) },
      {
        latency: () => (roll() < trouble ? roll() * 6_000 : 10 + roll() * 200),
        isLost: () => roll() < trouble,
        crashes: () => roll() < trouble / 2,
        patience: () => (roll() < 0.5 ? roll() * 6_000 : HOST_PATIENCE_MS),
        sarvam: () => {
          const what = roll();
          const tokens = 200 + Math.floor(roll() * 1_600); // never more than is set aside
          const after = roll() < 0.2 ? roll() * 7_000 : 300 + roll() * 700;
          if (what < 0.25) return { after, tokens, response: failure(what < 0.12 ? 503 : 429, "overloaded", { "retry-after": String(Math.floor(roll() * 6)) }) };
          if (what < 0.35) return { after, tokens, response: null };
          return { after, tokens, response: ok(reply("stack", 0.9, { tokens })) };
        },
      },
      NOON + Math.floor(roll() * 86_400_000), // some runs go past midnight
    );
    for (let n = 0; n < 14; n++) {
      host.clock.at(host.clock.now + roll() * 90_000, () => void host.visit(`line ${n}`, `198.51.100.${n % 5}`, roll() < 0.3 ? roll() * 3_000 : null).then((status) => { if (status === "stopped") stopped++; }));
    }
    // The owner looks at it now and then, and reopens it. The totals must survive that.
    for (let n = 1; n <= 3; n++) host.clock.at(host.clock.now + n * 40_000, () => host.set({ ONLINE_OPENING: `opening-${n}` }));
    await host.clock.run();
    assert.ok(host.bill.microInr <= limits.microInr, `run ${run}: the bill is ${host.bill.microInr} of ${limits.microInr}`);
    assert.ok(host.bill.sent <= limits.attempts, `run ${run}: ${host.bill.sent} of ${limits.attempts} requests`);
    assert.ok(host.bill.notOnRecord <= 0, `run ${run}: ${host.bill.notOnRecord} of the bill was not on record`);
    assert.ok([...host.bill.perDay.values()].every((count) => count <= limits.perDay + 1), `run ${run}: ${[...host.bill.perDay.values()]} of ${limits.perDay} a day`); // one may be sent just after midnight on the day before's count
    sent += host.bill.sent;
    if (host.bill.sent === limits.attempts || host.state().microInr + 9_000 > limits.microInr) full++;
  }
  t.diagnostic(`${sent} requests, ${stopped} questions stopped by the host, ${full} runs up to a limit`);
  assert.ok(sent > 1_200 && stopped > 20 && full > 50, `${sent} sent, ${stopped} stopped, ${full} full`); // it did try
});

test("a visitor who leaves while she is busy and Sarvam is overloaded doesn't close live play for everybody", async (t) => {
  let closed = 0;
  let answered = 0;
  for (let run = 1; run <= 60; run++) {
    const roll = chance(t, run);
    const overloaded = () => failure(503, "overloaded", { "retry-after": "5" });
    const host = attackedHost({}, { ...CALM, latency: () => 20 + roll() * 480, sarvam: (n) => ({ after: 4_000 + roll() * 900, tokens: 400, response: n < 8 ? overloaded() : ok(reply("stack", 0.9, { tokens: 400 })) }) });
    for (let n = 0; n < 4; n++) host.clock.at(host.clock.now + n * 300, () => void host.visit(`line ${n}`, `198.51.100.${n}`, 100).then((status) => { if (status === 200) answered++; }));
    await host.clock.run();
    assert.equal(host.bill.mostAtOnce, 1);
    host.clock.now += 60_000;
    if (host.ask({ do: "look" }) !== "ok") closed++;
  }
  t.diagnostic(`${closed} of 60 runs closed live play, ${answered} answers`);
  assert.equal(closed, 0);
});
