// Attempts and rupees: every limit is checked before fetch is called, and usage above
// the estimate is reported and stops the run.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { reservationMicroInr, summarise } from "../src/runner/ledger.ts";
import { failure, fakeProject, lastReceipt, ok, perfect, PROJECT, reply, respond, RUN_1, RUN_2, start } from "./helpers.ts";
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

test("reservations never pass the approved local limit, and it stops the run before fetch is called", async () => {
  const project = fakeProject();
  project.env.APPROVED_BUDGET_INR = "0.05";
  const { calls } = await start(project, RUN_1);
  assert.ok(calls.length > 1 && calls.length < 47);
  assert.equal(lastReceipt(project).stop_reason, "limit: local_budget");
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
  assert.equal(lastReceipt(project).stop_reason, "limit: local_budget");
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
  assert.equal(lastReceipt(project).local_budget.total_inr_both_runs, null);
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

// ---- Usage above the estimate. The local limit cannot prevent it, only report it and stop. ----

const reservedTokens = (body: string) => Buffer.byteLength(body, "utf8") + 500;
// Request `at` comes back with `tokens` of usage, or that much above what was reserved for it.
const billed = (at: number, tokens: number, answer = (t: number) => ok(reply("stack", 0.9, { tokens: t }))): Behaviour =>
  (seen) => (seen.number === at ? answer(tokens) : perfect(seen));

test("one oversized bill passes the approved limit: it is recorded as measured, and nothing more is sent", async () => {
  const project = fakeProject();
  project.env.APPROVED_BUDGET_INR = "0.02";
  const { calls, exitCode } = await start(project, RUN_1, billed(1, 50_000));
  assert.equal(calls.length, 1);
  assert.equal(exitCode, 1);
  const receipt = lastReceipt(project);
  assert.equal(receipt.status, "incomplete");
  assert.equal(receipt.stop_reason, "measured usage passed the approved local limit");
  assert.equal(receipt.input_tokens_measured, 50_000);
  assert.equal(receipt.est_cost_inr_before_gst, 0.2);
  assert.deepEqual(receipt.local_budget, {
    kind: "estimated local reservation limit",
    note: receipt.local_budget.note,
    approved_limit_inr_both_runs: 0.02,
    total_inr_both_runs: 0.25, // 50,000 tokens x ₹4 per million x 1.25
    over_the_limit_by_inr: 0.23,
    replies_over_their_reservation: [
      {
        number: 1,
        entry: "smoke",
        input_tokens_reserved_for: reservedTokens(calls[0].body),
        input_tokens_measured: 50_000,
        reserved_inr: reservedFor(calls[0].body) / 1e6,
        measured_inr: 0.25,
      },
    ],
  });
  assert.match(receipt.local_budget.note, /not a Sarvam billing cap, and the real bill can pass it/);
  assert.equal(summarise(project.ledger).microInr, 250_000);
  const printed = project.output.join("\n");
  assert.match(printed, /Request 1 used 50000 tokens, but \d+ were reserved for it/);
  assert.match(printed, /OVER the approved local limit by ₹0\.2300/);

  assert.equal((await start(project, RUN_1)).calls.length, 0, "the next attempt does not fit either");
  assert.equal(lastReceipt(project).stop_reason, "limit: local_budget");
});

test("usage above its reservation stops the run even when the limit is far away", async () => {
  const project = fakeProject();
  const { calls } = await start(project, RUN_1, billed(10, 20_000));
  assert.equal(calls.length, 10);
  const receipt = lastReceipt(project);
  assert.equal(receipt.stop_reason, "measured usage passed its reservation");
  assert.equal(receipt.local_budget.over_the_limit_by_inr, 0);
  assert.deepEqual(receipt.local_budget.replies_over_their_reservation.map((r: any) => r.number), [10]);
  assert.equal(receipt.requests[9].input_tokens, 20_000);
  assert.notEqual(receipt.requests[9].probabilities, null, "the answer itself was valid and is kept");
  assert.equal(summarise(project.ledger).microInr, 9 * 600 * 5 + 20_000 * 5);

  project.output.length = 0;
  await start(project, []);
  assert.match(project.output.join("\n"), /Replies that used more than was reserved for them: 1/);
  project.output.length = 0;
  await start(project, RUN_2);
  assert.match(project.output.join("\n"), /Earlier replies that used more than was reserved for them: 1/);
});

test("the line is exact: usage equal to the reservation goes on, one token more stops", async () => {
  const project = fakeProject();
  const smokeTokens = reservedTokens((await start(fakeProject(), RUN_1)).calls[0].body);
  assert.equal((await start(project, RUN_1, billed(1, smokeTokens))).calls.length, 47);
  assert.deepEqual(lastReceipt(project).local_budget.replies_over_their_reservation, []);
  assert.equal((await start(fakeProject(), RUN_1, billed(1, smokeTokens + 1))).calls.length, 1);
});

test("a reply we reject still counts what it says it used", async () => {
  const rejected = (tokens: number) => ok({ answers: {}, usage: { input_tokens: tokens } });
  const project = fakeProject();
  const { calls } = await start(project, RUN_1, billed(5, 30_000, rejected));
  assert.equal(calls.length, 5);
  const receipt = lastReceipt(project);
  assert.equal(receipt.stop_reason, "measured usage passed its reservation");
  assert.equal(receipt.requests[4].error.kind, "invalid_response");
  assert.equal(receipt.requests[4].outcome, "error");
  assert.equal(receipt.requests[4].input_tokens, 30_000);
  assert.equal(receipt.input_tokens_measured, 4 * 600 + 30_000);
  assert.equal(summarise(project.ledger).microInr, 4 * 600 * 5 + 30_000 * 5);

  const small = fakeProject();
  const run = await start(small, RUN_1, billed(5, 10, rejected));
  assert.equal(run.calls.length, 47, "a small one is an ordinary error");
  assert.equal(summarise(small.ledger).microInr, 46 * 600 * 5 + reservedFor(run.calls[4].body), "and keeps its full reservation");
});

test("a 503 that reports oversized usage is not retried", async () => {
  const busy = (tokens: number) => respond(503, { error: { code: "busy" }, usage: { input_tokens: tokens } });
  const project = fakeProject();
  assert.equal((await start(project, RUN_1, billed(5, 30_000, busy))).calls.length, 5);
  assert.equal(lastReceipt(project).stop_reason, "measured usage passed its reservation");
  assert.equal(summarise(project.ledger).microInr, 4 * 600 * 5 + 30_000 * 5);
  assert.equal((await start(fakeProject(), RUN_1, billed(5, 10, busy))).calls.length, 48, "an ordinary one is, once");
});

test("an absurd usage figure is recorded, not mistaken for a damaged ledger", async () => {
  for (const tokens of [Number.MAX_SAFE_INTEGER, 1e20]) {
    const project = fakeProject();
    assert.equal((await start(project, RUN_1, billed(3, tokens))).calls.length, 3);
    assert.equal(lastReceipt(project).stop_reason, "measured usage passed the approved local limit");
    assert.equal(lastReceipt(project).local_budget.replies_over_their_reservation[0].input_tokens_measured, tokens);
    assert.ok(summarise(project.ledger).microInr >= tokens * 5);
  }
});

test("a problem on the very last reply does not buy a second go with the same settings", async () => {
  for (const last of [billed(47, 20_000), ((seen) => (seen.number === 47 ? failure(402) : perfect(seen))) as Behaviour]) {
    const project = fakeProject();
    const { calls, exitCode } = await start(project, RUN_1, last);
    assert.equal(calls.length, 47);
    assert.equal(exitCode, 1);
    assert.notEqual(lastReceipt(project).stop_reason, null);
    assert.equal(lastReceipt(project).status, "complete");
    assert.equal((await start(project, RUN_2)).calls.length, 0);
  }
});
