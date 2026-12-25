import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  costMicroInr,
  DEFAULT_LIMITS,
  LedgerDamaged,
  LimitReached,
  appendEvent,
  reservationMicroInr,
  reserve,
  runProblems,
  settle,
  summarise,
  takeLock,
  timeInIst,
} from "../src/runner/ledger.ts";
import type { Provenance } from "../src/core/types.ts";
import type { Limits } from "../src/runner/ledger.ts";
import { tempFolder } from "./helpers.ts";

const PRINT = "a".repeat(64);
const OTHER = "b".repeat(64);
const NOW = Date.parse("2026-12-25T05:00:00Z");
const BIG = Number.MAX_SAFE_INTEGER;
const roomy: Limits = { attemptsPerRun: BIG, attemptsTotal: BIG, budgetMicroInr: BIG };

const newLedger = () => join(tempFolder(), "receipts", "ledger.jsonl");
const identity = (fingerprint = PRINT, input_sha256 = "d".repeat(64), provenance: Provenance = "human-authored") => ({ fingerprint, input_sha256, provenance });
const begin = (path: string, run: 1 | 2 = 1, who = identity()) => appendEvent(path, { type: "run_start", run, ...who }, NOW);
const book = (path: string, limits = roomy, run: 1 | 2 = 1, bodyBytes = 1_500, sent: "smoke" | "explanation" = "explanation") =>
  reserve(path, { run, sent, bodyBytes }, limits, NOW);
const refusedFor = (limit: string) => (error: unknown) => error instanceof LimitReached && error.limit === limit;

test("the shipped limits are 60, 120 and ₹10", () => {
  assert.deepEqual(DEFAULT_LIMITS, { attemptsPerRun: 60, attemptsTotal: 120, budgetMicroInr: 10_000_000 });
});

test("a reservation is (bytes + 500) x price x 1.25, counted in millionths of a rupee", () => {
  assert.equal(reservationMicroInr(1_500), 10_000); // 2,000 tokens x ₹4 per million x 1.25 = ₹0.01
  assert.equal(costMicroInr(600), 3_000);
  assert.equal(costMicroInr(0), 0);
  assert.equal(120 * reservationMicroInr(8_000), 5_100_000); // even the worst case is about ₹5
});

test("a reservation is written before anything else, and a valid answer settles it", () => {
  const path = newLedger();
  begin(path);
  const reservation = book(path);
  assert.equal(summarise(path).microInr, 10_000);
  settle(path, 1, reservation, 600, NOW);
  assert.equal(summarise(path).microInr, 3_000);
  assert.equal(summarise(path).attempts, 1);
});

test("an unsettled attempt keeps its full reservation, as after a crash, timeout or error", () => {
  const path = newLedger();
  begin(path);
  settle(path, 1, book(path), 600, NOW);
  book(path); // the program dies here: no settlement is ever written
  const afterRestart = summarise(path);
  assert.equal(afterRestart.attempts, 2);
  assert.equal(afterRestart.microInr, 3_000 + 10_000);
  assert.equal(afterRestart.runs[1].used, true);
  assert.equal(afterRestart.runs[1].status, "incomplete");
});

test("attempt 61 in a run is refused, and nothing is written", () => {
  const path = newLedger();
  begin(path);
  for (let i = 0; i < 60; i++) book(path, DEFAULT_LIMITS);
  const before = readFileSync(path, "utf8");
  assert.throws(() => book(path, DEFAULT_LIMITS), refusedFor("attempts_in_run"));
  assert.equal(readFileSync(path, "utf8"), before);
});

test("attempt 121 overall is refused, across both runs", () => {
  const path = newLedger();
  const limits = { ...DEFAULT_LIMITS, attemptsPerRun: 1_000 }; // so that only the total can stop it
  begin(path, 1);
  for (let i = 0; i < 70; i++) book(path, limits, 1);
  begin(path, 2);
  for (let i = 0; i < 50; i++) book(path, limits, 2);
  assert.equal(summarise(path).attempts, 120);
  assert.throws(() => book(path, limits, 2), refusedFor("attempts_in_total"));
});

test("the rupee limit is exact: reaching it is allowed, passing it is not", () => {
  const path = newLedger();
  begin(path);
  const limits = { ...roomy, budgetMicroInr: 20_000 };
  book(path, limits);
  book(path, limits);
  assert.throws(() => book(path, limits, 1, 0), refusedFor("local_budget"));
  const tight = newLedger();
  begin(tight);
  assert.throws(() => book(tight, { ...roomy, budgetMicroInr: 9_999 }), refusedFor("local_budget"));
});

test("a run counts as used once an explanation is booked, not by smoke calls", () => {
  const path = newLedger();
  begin(path);
  book(path, roomy, 1, 1_500, "smoke");
  assert.equal(summarise(path).runs[1].used, false);
  assert.equal(summarise(path).attempts, 1);
  book(path);
  assert.equal(summarise(path).runs[1].used, true);
});

test("which run may start", () => {
  const path = newLedger();
  const may = (run: 1 | 2, print = PRINT) => runProblems(summarise(path), run, identity(print)).length === 0;
  assert.deepEqual([may(1), may(2)], [true, false]); // run 2 needs a run 1
  begin(path, 1);
  book(path, roomy, 1, 1_500, "smoke");
  appendEvent(path, { type: "run_end", run: 1, status: "incomplete" }, NOW);
  assert.deepEqual([may(1), may(2)], [true, false]); // a failed smoke call used nothing up
  begin(path, 1);
  book(path);
  assert.deepEqual([may(1), may(2)], [false, true]); // crashed part way: run 2 may use the same settings
  appendEvent(path, { type: "run_end", run: 1, status: "complete" }, NOW);
  assert.deepEqual([may(1), may(2), may(2, OTHER)], [false, false, true]); // complete: settings must change
  begin(path, 2, identity(OTHER));
  book(path, roomy, 2);
  assert.deepEqual([may(1, OTHER), may(2, "c".repeat(64))], [false, false]); // both used: no third run
});

test("run 2 must keep run 1's examples and provenance, complete or not", () => {
  for (const status of ["complete", "incomplete"] as const) {
    const path = newLedger();
    begin(path);
    book(path);
    appendEvent(path, { type: "run_end", run: 1, status }, NOW);
    const problems = (...who: Parameters<typeof identity>) => runProblems(summarise(path), 2, identity(...who)).join();
    assert.equal(problems(OTHER), "");
    assert.match(problems(OTHER, "e".repeat(64)), /same explanations as run 1/);
    assert.match(problems(OTHER, undefined, "ai-assisted-development"), /cannot relabel/);
  }
});

test("a measured amount above its reservation is kept as it is and counted, however large", () => {
  for (const tokens of [2_001, 1_000_000, Number.MAX_SAFE_INTEGER, 1e20]) {
    const path = newLedger();
    begin(path);
    settle(path, 1, book(path), tokens, NOW); // 2,000 tokens were reserved
    assert.equal(summarise(path).microInr, costMicroInr(tokens));
    assert.equal(summarise(path).overruns, 1);
    assert.throws(() => book(path, { ...roomy, budgetMicroInr: 10_005 }), refusedFor("local_budget"));
  }
  const path = newLedger();
  begin(path);
  settle(path, 1, book(path), 2_000, NOW);
  assert.equal(summarise(path).overruns, 0);
});

// ---- Damage ----

function healthyLedger(): { path: string; lines: string[] } {
  const path = newLedger();
  begin(path);
  settle(path, 1, book(path), 600, NOW);
  settle(path, 1, book(path), 700, NOW);
  appendEvent(path, { type: "run_end", run: 1, status: "complete" }, NOW);
  return { path, lines: readFileSync(path, "utf8").trimEnd().split("\n") };
}

const DAMAGE: [string, (lines: string[]) => string][] = [
  ["empty", () => ""],
  ["cut off in the middle of a line", (l) => l.join("\n").slice(0, -20)],
  ["cut off just before the last line break", (l) => l.join("\n")],
  ["a line that is not JSON", (l) => `${l.toSpliced(2, 1, "oops").join("\n")}\n`],
  ["a line that is null", (l) => `${l.toSpliced(2, 1, "null").join("\n")}\n`],
  ["a blank line", (l) => `${l.toSpliced(2, 0, "").join("\n")}\n`],
  ["a missing line", (l) => `${l.toSpliced(2, 1).join("\n")}\n`],
  ["the first line missing", (l) => `${l.slice(1).join("\n")}\n`],
  ["a repeated line", (l) => `${l.toSpliced(2, 0, l[1]).join("\n")}\n`],
  ["two lines swapped", (l) => `${[l[0], l[2], l[1], ...l.slice(3)].join("\n")}\n`],
  ["an amount lowered", (l) => `${l.map((x) => x.replace('"micro_inr":10000', '"micro_inr":1')).join("\n")}\n`],
];

for (const [why, damage] of DAMAGE) {
  test(`damage is noticed: ${why}`, () => {
    const { path, lines } = healthyLedger();
    assert.equal(summarise(path).attempts, 2);
    writeFileSync(path, damage(lines));
    assert.throws(() => summarise(path), LedgerDamaged);
    assert.throws(() => book(path), LedgerDamaged);
  });
}

test("well-formed lines that make no sense are damage too", () => {
  const nonsense: Parameters<typeof appendEvent>[1][] = [
    { type: "settle", run: 1, reservation: 99, input_tokens: 1, micro_inr: 5 }, // settles nothing
    { type: "settle", run: 1, reservation: 2, input_tokens: 1, micro_inr: 5 }, // settled already
    { type: "reserve", run: 1, sent: "explanation", body_bytes: 10, micro_inr: -5 }, // money back
    { type: "reserve", run: 2, sent: "explanation", body_bytes: 10, micro_inr: 5 }, // run 2 never started
    { type: "reserve", run: 3 as 1, sent: "explanation", body_bytes: 10, micro_inr: 5 },
    { type: "run_start", run: 2, ...identity(PRINT, "not a hash") },
    { type: "run_start", run: 2, ...identity(PRINT, undefined, "owner-authored" as Provenance) },
    { type: "run_start", run: 2, fingerprint: PRINT } as never, // the layout before provenance was recorded
    { type: "refund" as "reserve", run: 1, sent: "explanation", body_bytes: 10, micro_inr: 5 },
  ];
  for (const event of nonsense) {
    const { path } = healthyLedger();
    appendEvent(path, event, NOW);
    assert.throws(() => summarise(path), LedgerDamaged, JSON.stringify(event));
  }
});

test("a ledger that vanished while receipts remain is damage, not a fresh budget", () => {
  const { path } = healthyLedger();
  writeFileSync(join(dirname(path), "run-1-20261225103000000.json"), "{}");
  rmSync(path);
  assert.throws(() => summarise(path), LedgerDamaged);
});

test("a ledger that cannot be read is damage", () => {
  const path = newLedger();
  mkdirSync(path, { recursive: true }); // a folder where the file should be
  assert.throws(() => summarise(path), LedgerDamaged);
});

test("the ledger only ever grows", () => {
  const { path } = healthyLedger();
  const before = readFileSync(path, "utf8");
  book(path);
  const after = readFileSync(path, "utf8");
  assert.ok(after.startsWith(before) && after.length > before.length);
});

test("text added by something else is noticed", () => {
  const { path } = healthyLedger();
  appendFileSync(path, '{"type":"reserve"}\n');
  assert.throws(() => summarise(path), LedgerDamaged);
});

test("the lock is exclusive until it is released", () => {
  const path = join(tempFolder(), "receipts", "run.lock");
  const release = takeLock(path, NOW);
  assert.ok(release);
  assert.equal(takeLock(path, NOW), null);
  release();
  const again = takeLock(path, NOW);
  assert.ok(again);
  again();
});

test("times are written in IST", () => {
  assert.equal(timeInIst(NOW), "2026-12-25T10:30:00.000+05:30");
});
