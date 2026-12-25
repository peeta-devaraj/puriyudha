import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBeliefRequest, callPrism, PrismError } from "../src/sarvam/prism.ts";
import type { CallOptions } from "../src/sarvam/prism.ts";
import { candidates, failure, fakePrism, KEY, ok, reply, respond } from "./helpers.ts";
import type { Behaviour } from "./helpers.ts";

const TEXT = "zqx private words vvk";
const BODY = buildBeliefRequest([TEXT], candidates);
const good = () => ok(reply("stack", 0.9));
const seatBudget = () => failure(429, "seat_budget_exhausted_error");

async function call(behave: Behaviour, extra: Partial<CallOptions> = {}) {
  const prism = fakePrism([], behave);
  const attempts: number[] = [];
  let result: Awaited<ReturnType<typeof callPrism>> | null = null;
  let error: unknown = null;
  try {
    result = await callPrism(BODY, {
      fetchImpl: prism.fetchImpl,
      key: KEY,
      timeoutMs: 1_000,
      beforeAttempt: (n) => void attempts.push(n),
      sleep: prism.time.sleep,
      clock: prism.time.clock,
      random: () => 0.5,
      ...extra,
    });
  } catch (caught) {
    error = caught;
  }
  return { result, error: error as PrismError | null, attempts, calls: prism.calls, sleeps: prism.time.sleeps };
}

// Answers the first call one way and every later call well.
const firstThenGood = (first: () => Response): Behaviour => ({ number }) => (number === 1 ? first() : good());

test("a good call posts the exact body with the key in its own header", async () => {
  const { result, calls } = await call(good);
  assert.equal(result?.attempts, 1);
  assert.equal(result?.answer.choice, "stack");
  assert.equal(result?.requestId, "req-0001");
  assert.equal(calls[0].url, "https://api.sarvam.ai/v2/systemone");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].body, BODY);
  assert.equal((calls[0].init.headers as Record<string, string>)["api-subscription-key"], KEY);
  assert.equal(calls[0].init.redirect, "error");
});

for (const status of [503, 429]) {
  test(`${status} is retried once, and only once`, async () => {
    const recovered = await call(firstThenGood(() => failure(status, "rate_limit")));
    assert.equal(recovered.result?.attempts, 2);
    assert.deepEqual(recovered.attempts, [1, 2]);

    const stuck = await call(() => failure(status, "rate_limit"));
    assert.equal(stuck.calls.length, 2);
    assert.equal(stuck.error?.kind, "http");
    assert.equal(stuck.error?.status, status);
  });
}

const NEVER_RETRIED: [string, Behaviour, string][] = [
  ["429 with an exhausted seat budget", seatBudget, "http"],
  ...[400, 401, 402, 403, 404, 422, 500, 502, 504].map(
    (status): [string, Behaviour, string] => [`status ${status}`, () => failure(status), "http"],
  ),
  ["a 201 that looks fine", () => respond(201, reply("stack", 0.9)), "http"],
  ["a rejected reply", () => ok({ answers: {} }), "invalid_response"],
  ["a reply that is not JSON", () => respond(200, "<html>busy</html>"), "invalid_response"],
  ["an empty reply", () => respond(200, ""), "invalid_response"],
  ["a broken connection", () => Promise.reject(new TypeError("fetch failed")), "network"],
];
for (const [why, behave, kind] of NEVER_RETRIED) {
  test(`never retried: ${why}`, async () => {
    const { calls, error, sleeps } = await call(behave);
    assert.equal(calls.length, 1);
    assert.deepEqual(sleeps, []);
    assert.ok(error instanceof PrismError);
    assert.equal(error.kind, kind);
  });
}

test("the seat budget error is marked, so the run can stop", async () => {
  assert.equal((await call(seatBudget)).error?.seatBudgetExhausted, true);
  assert.equal((await call(() => failure(429, "rate_limit"))).error?.seatBudgetExhausted, false);
});

test("a 503 followed by a different failure ends there", async () => {
  const { calls, error } = await call(({ number }) => (number === 1 ? failure(503) : failure(401)));
  assert.equal(calls.length, 2);
  assert.equal(error?.status, 401);
});

test("a reply that never comes ends in a timeout, is aborted and is not retried", async () => {
  let aborted = false;
  const fetchImpl = ((_url: string, init: RequestInit) =>
    new Promise((_, reject) => {
      init.signal!.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("aborted"));
      });
    })) as unknown as typeof fetch;
  const { error, attempts } = await call(good, { fetchImpl, timeoutMs: 20 });
  assert.equal(error?.kind, "timeout");
  assert.equal(aborted, true);
  assert.deepEqual(attempts, [1]);
});

test("a fetch that ignores the abort, and a body that stalls, both time out", async () => {
  const deaf = (() => new Promise(() => {})) as unknown as typeof fetch;
  assert.equal((await call(good, { fetchImpl: deaf, timeoutMs: 20 })).error?.kind, "timeout");
  const stalled = (async () => new Response(new ReadableStream({ start() {} }), { status: 200 })) as unknown as typeof fetch;
  assert.equal((await call(good, { fetchImpl: stalled, timeoutMs: 20 })).error?.kind, "timeout");
});

test("the wait before a retry is 0.5 to 1.5 s, or Retry-After when that is 5 s or less", async () => {
  const waits = async (retryAfter: string | null, random: number) => {
    const headers = retryAfter === null ? {} : { "retry-after": retryAfter };
    const { sleeps, calls } = await call(firstThenGood(() => failure(429, "rate_limit", headers)), { random: () => random });
    assert.equal(calls.length, 2);
    return sleeps;
  };
  assert.deepEqual(await waits(null, 0), [500]);
  assert.deepEqual(await waits(null, 1), [1_500]);
  assert.deepEqual(await waits("2", 0), [2_000]);
  assert.deepEqual(await waits("5", 0), [5_000]);
  assert.deepEqual(await waits("6", 0), [500]); // too long: back to the normal wait
  assert.deepEqual(await waits("soon", 0), [500]);
  assert.deepEqual(await waits("-1", 0), [500]);
});

test("latency covers the first send to the valid answer, retry included", async () => {
  const { result } = await call(firstThenGood(() => failure(503)));
  assert.equal(result?.latencyMs, 100 + 1_000 + 100); // two replies of 100 ms and a 1 s wait
});

test("beforeAttempt can refuse the first attempt or the retry, and then nothing is sent", async () => {
  const refuseAt = (n: number) => (attempt: number) => {
    if (attempt === n) throw new Error("refused");
  };
  const first = await call(good, { beforeAttempt: refuseAt(1) });
  assert.equal(first.calls.length, 0);
  assert.equal(first.error?.message, "refused");
  const second = await call(() => failure(503), { beforeAttempt: refuseAt(2) });
  assert.equal(second.calls.length, 1);
  assert.equal(second.error?.message, "refused");
});

test("errors carry the status and request id, never the key or our text", async () => {
  const echo = { error: { code: "bad", message: `${KEY} ${TEXT}`, request_id: "req-42" } };
  const { error } = await call(() => respond(400, echo));
  assert.equal(error?.status, 400);
  assert.equal(error?.requestId, "req-42");

  const leaks: Behaviour[] = [
    () => respond(400, { error: { request_id: KEY } }),
    () => respond(400, { error: { request_id: "private" } }),
    () => respond(400, { error: { request_id: "two words" } }),
    () => respond(400, echo, { "x-request-id": `id-${KEY}` }),
    () => respond(200, `${KEY} ${TEXT}`),
    () => Promise.reject(new TypeError(`bad header ${KEY}`)),
  ];
  for (const leak of leaks) {
    const { error: caught } = await call(leak);
    const everything = [caught?.message, caught?.stack, JSON.stringify(caught), String(caught?.cause)].join(" ");
    assert.ok(!everything.includes(KEY), "the key leaked");
    for (const word of TEXT.split(" ")) assert.ok(!everything.includes(word), `"${word}" leaked`);
  }
});
