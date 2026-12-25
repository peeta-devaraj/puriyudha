// Attempts and rupees: every limit holds before fetch is called.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { reservationMicroInr, summarise } from "../src/runner/ledger.ts";
import { failure, fakeProject, lastReceipt, perfect, PROJECT, RUN_1, RUN_2, start } from "./helpers.ts";
import type { Behaviour } from "./helpers.ts";

const reservedFor = (body: string) => reservationMicroInr(Buffer.byteLength(body, "utf8"));

test("retries use up attempts: attempt 61 is refused before fetch is called", async () => {
  const project = fakeProject();
  const everySecond: Behaviour = (seen) => (seen.number % 2 === 1 ? failure(503) : perfect(seen));
  const { calls } = await start(project, RUN_1, everySecond);
  assert.equal(calls.length, 60);
  const receipt = lastReceipt(project);
  assert.deepEqual([receipt.attempts, receipt.retries], [60, 30]);
  assert.equal(receipt.stop_reason, "limit: attempts_in_run");
  assert.equal(receipt.status, "incomplete");
  assert.equal(receipt.errors_by_kind.refused, 1);
});

test("both runs together never pass 120 attempts", async () => {
  const project = fakeProject();
  const everySecond: Behaviour = (seen) => (seen.number % 2 === 1 ? failure(503) : perfect(seen));
  const first = await start(project, RUN_1, everySecond);
  const second = await start(project, RUN_2, everySecond);
  assert.equal(first.calls.length + second.calls.length, 120);
  assert.equal(summarise(project.ledger).attempts, 120);
  assert.equal((await start(project, RUN_1)).calls.length + (await start(project, RUN_2)).calls.length, 0);
});

test("failed smoke calls eat into the same 60 attempts", async () => {
  const project = fakeProject();
  for (let i = 0; i < 20; i++) assert.equal((await start(project, RUN_1, () => failure(500))).calls.length, 1);
  assert.equal((await start(project, RUN_1)).calls.length, 40);
  assert.equal(lastReceipt(project).stop_reason, "limit: attempts_in_run");
});

test("the approved budget is never passed, and stops the run before fetch is called", async () => {
  const project = fakeProject();
  project.env.APPROVED_BUDGET_INR = "0.05";
  const { calls } = await start(project, RUN_1);
  assert.ok(calls.length > 1 && calls.length < 47);
  assert.equal(lastReceipt(project).stop_reason, "limit: budget");
  const spent = summarise(project.ledger).microInr;
  assert.ok(spent <= 50_000);
  assert.ok(spent + reservedFor(calls.at(-1)!.body) > 50_000 - 100, "it stopped only when the next one would not fit");
});

test("the budget covers both runs together, not each one", async () => {
  const project = fakeProject();
  project.env.APPROVED_BUDGET_INR = "0.20";
  const first = await start(project, RUN_1, (seen) => (seen.number === 46 ? failure(402) : perfect(seen)));
  assert.equal(first.calls.length, 46);
  const second = await start(project, RUN_2);
  assert.ok(second.calls.length < 47);
  assert.equal(lastReceipt(project).stop_reason, "limit: budget");
  assert.ok(summarise(project.ledger).microInr <= 200_000);
});

test("a ledger damaged during a run stops it before the next request", async () => {
  const project = fakeProject();
  const { calls } = await start(project, RUN_1, (seen) => {
    if (seen.number === 5) appendFileSync(project.ledger, "oops\n");
    return perfect(seen);
  });
  assert.equal(calls.length, 5);
  assert.equal(lastReceipt(project).status, "incomplete");
  assert.equal(lastReceipt(project).stop_reason, "the ledger cannot be trusted");
  assert.equal(lastReceipt(project).ledger_total_inr_both_runs, null);
});

test("a process killed while waiting for a reply loses nothing, and leaves the lock behind", async () => {
  const project = fakeProject();
  assert.throws(
    () => execFileSync(process.execPath, [join(PROJECT, "test", "crash-child.ts"), project.root], { stdio: "pipe" }),
    (error: { status: number }) => error.status === 9,
  );
  // Three answers were settled. The fourth was booked and sent, then the process died.
  assert.deepEqual(project.receipts(), []);
  const lines = readFileSync(project.ledger, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line));
  const reserved = lines.filter((l) => l.type === "reserve");
  assert.deepEqual([reserved.length, lines.filter((l) => l.type === "settle").length], [4, 3]);
  const spent = summarise(project.ledger);
  assert.equal(spent.attempts, 4);
  assert.equal(spent.microInr, 3 * 600 * 5 + reservationMicroInr(reserved[3].body_bytes));
  assert.deepEqual([spent.runs[1].used, spent.runs[1].status], [true, "incomplete"]);

  // The lock is still there, so nothing starts until the owner removes it.
  const lock = join(project.root, "receipts", "run.lock");
  assert.equal(existsSync(lock), true);
  assert.equal((await start(project, RUN_2)).calls.length, 0);
  rmSync(lock);
  assert.equal((await start(project, RUN_2)).calls.length, 47);
  assert.equal(summarise(project.ledger).attempts, 4 + 47);
});
