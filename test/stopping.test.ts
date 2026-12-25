// What stops a run, and what does not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { reservationMicroInr, summarise } from "../src/runner/ledger.ts";
import { failure, fakeProject, lastReceipt, ok, perfect, RUN_1, smokeLines, start } from "./helpers.ts";
import type { Behaviour } from "./helpers.ts";

const reservedFor = (body: string) => reservationMicroInr(Buffer.byteLength(body, "utf8"));

const SMOKE_FAILURES: [string, Behaviour, number][] = [
  ["401", () => failure(401), 1],
  ["500", () => failure(500), 1],
  ["503 twice", () => failure(503), 2],
  ["a rejected reply", () => ok({}), 1],
  ["a broken connection", () => Promise.reject(new TypeError("fetch failed")), 1],
];
for (const [why, behave, sent] of SMOKE_FAILURES) {
  test(`a failed smoke call sends nothing else: ${why}`, async () => {
    const project = fakeProject();
    const { calls, exitCode } = await start(project, RUN_1, behave);
    assert.equal(calls.length, sent);
    assert.equal(exitCode, 1);
    assert.ok(calls.every((c) => c.heard[0] === smokeLines[0]));
    const receipt = lastReceipt(project);
    assert.equal(receipt.status, "incomplete");
    assert.equal(receipt.counts_as_used_run, false);
    assert.equal(receipt.idea.verdict, "not decided");
    const spent = summarise(project.ledger);
    assert.equal(spent.attempts, sent); // it still counts towards the 120 and the budget
    assert.equal(spent.microInr, sent * reservedFor(calls[0].body));
    assert.equal((await start(project, RUN_1)).calls.length, 47, "run 1 is still available");
  });
}

for (const status of [400, 401, 402, 403, 422]) {
  test(`status ${status} part way stops the run at once`, async () => {
    const project = fakeProject();
    const { calls } = await start(project, RUN_1, (seen) => (seen.number === 8 ? failure(status) : perfect(seen)));
    assert.equal(calls.length, 8);
    assert.equal(lastReceipt(project).stop_reason, `status ${status}`);
    assert.equal(lastReceipt(project).status, "incomplete");
  });
}

test("an exhausted seat budget stops the run at once, without a retry", async () => {
  const project = fakeProject();
  const { calls } = await start(project, RUN_1, (seen) => (seen.number === 8 ? failure(429, "seat_budget_exhausted_error") : perfect(seen)));
  assert.equal(calls.length, 8);
  assert.equal(lastReceipt(project).stop_reason, "seat budget exhausted");
});

test("three errors in a row stop the run, two do not", async () => {
  const fails = (numbers: number[]): Behaviour => (seen) => (numbers.includes(seen.number) ? failure(500) : perfect(seen));
  const three = fakeProject();
  assert.equal((await start(three, RUN_1, fails([5, 6, 7]))).calls.length, 7);
  assert.equal(lastReceipt(three).stop_reason, "3 errors in a row");
  const spread = fakeProject();
  assert.equal((await start(spread, RUN_1, fails([5, 6, 8, 9]))).calls.length, 47);
  assert.equal(lastReceipt(spread).status, "complete");
});

test("a timeout is recorded, keeps its full reservation and does not stop the run", async () => {
  const project = fakeProject();
  const { calls } = await start(project, RUN_1, (seen) => (seen.number === 20 ? new Promise<Response>(() => {}) : perfect(seen)), { timeoutMs: 30 });
  assert.equal(calls.length, 47);
  const receipt = lastReceipt(project);
  assert.equal(receipt.errors_by_kind.timeout, 1);
  assert.equal(summarise(project.ledger).microInr, 46 * 600 * 5 + reservedFor(calls[19].body));
});

test("the owner can stop a run between requests", async () => {
  const project = fakeProject();
  let sent = 0;
  const { calls } = await start(project, RUN_1, (seen) => ((sent = seen.number), perfect(seen)), { shouldStop: () => sent >= 6 });
  assert.equal(calls.length, 6);
  assert.equal(lastReceipt(project).stop_reason, "stopped by the owner");
});
