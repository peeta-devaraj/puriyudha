// Whole runs against a pretend Sarvam: the dry run, the full run, errors and privacy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  deck,
  failure,
  fakeProject,
  KEY,
  lastReceipt,
  ok,
  perfect,
  PROJECT,
  reply,
  RUN_1,
  RUN_2,
  smokeLines,
  start,
  tempFolder,
} from "./helpers.ts";
import type { Behaviour, Project } from "./helpers.ts";

const markOf = (receipt: any, n: number) => [...receipt.idea.marks, ...receipt.three_piles.marks].find((m: any) => m.mark === n);

// ---- Dry run ----

test("a dry run sends nothing, reads no environment, writes nothing and reports 47, 94, 60 and 120", async () => {
  const project = fakeProject();
  const env = new Proxy({}, { get: () => assert.fail("a dry run must not read the environment") });
  const { calls, exitCode } = await start(project, [], perfect, { env });
  assert.equal(calls.length, 0);
  assert.equal(exitCode, 0);
  const printed = project.output.join("\n");
  assert.match(printed, /One run: +47 +\(1 smoke, 36 clear, 4 vague, 6 pair\)/);
  assert.match(printed, /Both runs: 94/);
  assert.match(printed, /One run: +60/);
  assert.match(printed, /Both runs: 120/);
  assert.match(printed, /Local limit, both runs: +₹10\.00/);
  assert.match(printed, /not a Sarvam billing cap, and the real bill can pass it/);
  assert.doesNotMatch(printed, /hard|guarantee/i);
  assert.match(printed, /Attempts left, both runs: +120 of 120/);
  assert.match(printed, /Explanations: ready/);
  assert.match(printed, /Provenance: ai-assisted-development/);
  assert.doesNotMatch(printed, /rough estimate/);
  assert.equal(existsSync(project.ledger), false);
  assert.deepEqual(project.receipts(), []);
});

test("--run without --live is still a dry run", async () => {
  assert.equal((await start(fakeProject(), ["--run", "1"])).calls.length, 0);
});

test("without the explanations file, a dry run uses the template and says so", async () => {
  const project = fakeProject();
  rmSync(join(project.root, "fixtures", "owner-explanations.json"));
  const { calls, exitCode } = await start(project, []);
  const printed = project.output.join("\n");
  assert.equal(calls.length, 0);
  assert.equal(exitCode, 0);
  assert.match(printed, /file is missing, so this uses the template. The cost is a rough estimate/);
  assert.match(printed, /One run: +47/);
});

test("the real command, run as its own process, is a dry run by default", () => {
  const script = join(PROJECT, "scripts", "spike.ts");
  const env = { ...process.env, SARVAM_API_KEY: KEY, APPROVED_BUDGET_INR: "10" };
  const printed = execFileSync(process.execPath, [script], { env, encoding: "utf8", cwd: tempFolder() });
  assert.match(printed, /^DRY RUN\. Nothing is sent/);
  for (const expected of [/One run: +47/, /Both runs: 94/, /One run: +60/, /Both runs: 120/]) assert.match(printed, expected);
  assert.ok(!printed.includes(KEY));
});

test("a dry run after a run shows what is left, and reports a damaged ledger", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  project.output.length = 0;
  assert.equal((await start(project, [])).exitCode, 0);
  assert.match(project.output.join("\n"), /Attempts left, both runs: +73 of 120/);
  assert.match(project.output.join("\n"), /Run 1: used, complete, 47 attempts/);
  appendFileSync(project.ledger, "oops\n");
  project.output.length = 0;
  assert.equal((await start(project, [])).exitCode, 1);
  assert.match(project.output.join("\n"), /The ledger cannot be trusted.*Live mode will refuse to start/);
});

// ---- A full fake run ----

test("a full fake run sends exactly 47 requests, smoke call first", async () => {
  const project = fakeProject();
  const { calls, exitCode } = await start(project, RUN_1);
  assert.equal(calls.length, 47);
  assert.equal(exitCode, 0);

  const [smoke, ...rest] = calls.map((c) => c.heard);
  assert.deepEqual(smoke, smokeLines);
  const of = (kind: string) => project.entries.filter((e) => e.kind === kind).map((e) => e.lines);
  assert.deepEqual(rest, [
    ...of("clear").flatMap((lines) => [lines.slice(0, 1), lines.slice(0, 2), lines]),
    ...of("vague"),
    ...of("pair"),
  ]);
});

test("the receipt of a full fake run", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  const receipt = lastReceipt(project);
  assert.equal(receipt.evidence, "development");
  assert.equal(receipt.source, "fake");
  assert.equal(receipt.status, "complete");
  assert.equal(receipt.stop_reason, null);
  assert.equal(receipt.run, 1);
  assert.equal(receipt.counts_as_used_run, true);
  assert.match(receipt.run_at_ist, /\+05:30$/);
  assert.match(receipt.commit, /^([0-9a-f]{40}|unknown)$/);
  assert.match(receipt.settings_fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(receipt.model_id, "sarvam-prism");
  assert.deepEqual([receipt.attempts, receipt.retries, receipt.requests_planned], [47, 0, 47]);
  assert.equal(receipt.input_tokens_measured, 47 * 600);
  assert.ok(Math.abs(receipt.est_cost_inr_before_gst - (47 * 600 * 4) / 1e6) < 1e-12);
  assert.ok(Math.abs(receipt.local_budget.total_inr_both_runs - (47 * 600 * 5) / 1e6) < 1e-12);
  assert.deepEqual(receipt.latency_ms, { answers: 47, p50: 100, p95: 100 });
  assert.equal(receipt.idea.verdict, "passed");
  assert.equal(receipt.three_piles.verdict, "passed");
  const all = receipt.outcomes.clear.all_lines;
  assert.deepEqual([all.overall.right_locked, all.en.right_locked, all["ta-en"].right_locked], [12, 6, 6]);
  assert.equal(receipt.outcomes.vague.all_lines.overall.no_lock, 4);
  assert.equal(receipt.requests.length, 47);
  assert.equal(receipt.warning, null);
});

test("requests start at least 600 ms apart, retries included", async () => {
  const project = fakeProject();
  const flaky: Behaviour = (seen) => (seen.number % 9 === 0 ? failure(503, "busy", { "retry-after": "0" }) : perfect(seen));
  const { calls } = await start(project, RUN_1, flaky);
  assert.ok(calls.length > 47);
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].startedAt - calls[i - 1].startedAt >= 600);
});

test("run 2 prints and records that it is development tuning", async () => {
  const project = fakeProject();
  await start(project, RUN_1, (seen) => (seen.number === 5 ? failure(402) : perfect(seen)));
  project.output.length = 0;
  await start(project, RUN_2);
  const sentence = "Development tuning on the same 22 examples. Not independent evidence.";
  assert.ok(project.output.includes(sentence));
  assert.equal(lastReceipt(project).warning, sentence);
});

// ---- Errors, abstentions and undecided marks ----

test("rejected replies are counted as errors and never as abstentions", async () => {
  const project = fakeProject();
  const behave: Behaviour = (seen) => {
    if (seen.stage === 3 && seen.entry?.kind === "clear") {
      if (seen.entry.card_id === "stack") return ok(reply("not_enough_yet", 0.9)); // a genuine abstention
      if (seen.entry.card_id === "loop") {
        const bad = reply("not_enough_yet", 0.9); // looks like one, but breaks the rules
        bad.answers.concept.probabilities.queue = 0.5;
        return ok(bad);
      }
    }
    return perfect(seen);
  };
  await start(project, RUN_1, behave);
  const receipt = lastReceipt(project);
  const all = receipt.outcomes.clear.all_lines.overall;
  assert.deepEqual([all.abstained, all.error, all.right_locked], [1, 1, 10]);
  assert.equal(receipt.errors_by_kind.invalid_response, 1);
  assert.deepEqual(receipt.genuine_abstentions, { clear: 1, vague: 4, pair: 0 });
  const rejected = receipt.requests.find((r: any) => r.error !== null);
  assert.equal(rejected.entry, "clear:loop");
  assert.equal(rejected.outcome, "error");
  assert.equal(rejected.error.reason, "the probabilities do not add up to 1");
  assert.equal(rejected.probabilities, null);
});

test("an error in a needed result gives 'not decided', even when the rest would pass", async () => {
  const failOn = (kind: string, cardId: string | null): Behaviour => {
    let done = false;
    return (seen) => {
      if (!done && seen.entry?.kind === kind && seen.entry.card_id === cardId && seen.stage === 3) {
        done = true;
        return failure(500);
      }
      return perfect(seen);
    };
  };
  const verdicts = async (behave: Behaviour) => {
    const project = fakeProject();
    await start(project, RUN_1, behave);
    const receipt = lastReceipt(project);
    return { marks: [1, 2, 3, 4, 5, 6].map((n) => markOf(receipt, n).verdict), idea: receipt.idea.verdict, piles: receipt.three_piles.verdict };
  };
  const [no, yes] = ["not decided", "passed"];
  assert.deepEqual(await verdicts(failOn("clear", "stack")), { marks: [no, yes, no, no, no, yes], idea: no, piles: yes });
  assert.deepEqual(await verdicts(failOn("clear", "queue")), { marks: [no, yes, no, no, no, no], idea: no, piles: no });
  assert.deepEqual(await verdicts(failOn("vague", null)), { marks: [yes, no, yes, yes, no, yes], idea: no, piles: yes });
  assert.deepEqual(await verdicts(failOn("pair", "queue")), { marks: [yes, yes, yes, yes, no, no], idea: no, piles: no });
});

// ---- Privacy ----

function everythingWritten(project: Project): string {
  const files = [project.ledger, ...project.receipts()].filter((f) => existsSync(f));
  return [...files.map((f) => readFileSync(f, "utf8")), ...project.output].join("\n");
}

test("no receipt, ledger line or printed line holds the key or any explanation", async () => {
  const echoing: Behaviour = (seen) => {
    const words = `${KEY} ${seen.heard.join(" ")}`;
    if (seen.number % 7 === 0) return failure(500, words, { "x-request-id": seen.heard[0].split(" ")[0] });
    if (seen.number % 7 === 3) return ok({ answers: { concept: { type: words } } });
    if (seen.number % 7 === 5) return Promise.reject(new TypeError(words));
    return perfect(seen);
  };
  for (const behave of [perfect, echoing]) {
    const project = fakeProject();
    await start(project, RUN_1, behave);
    const written = everythingWritten(project);
    assert.ok(written.length > 5_000);
    assert.ok(!written.includes(KEY), "the key was written");
    for (const line of [...project.entries.flatMap((e) => e.lines), ...smokeLines]) {
      assert.ok(!written.includes(line), "an explanation was written");
      if (!smokeLines.includes(line)) for (const word of line.split(" ")) assert.ok(!written.includes(word), `"${word}" was written`);
    }
  }
});

test("forbidden words in the explanations are listed in the receipt, and the text is sent untouched", async () => {
  const project = fakeProject();
  const entry = project.entries.find((e) => e.kind === "clear" && e.card_id === "stack")!;
  entry.lines[1] = "zqx plates vvk";
  project.writeEntries(project.entries);
  const { calls } = await start(project, RUN_1);
  assert.deepEqual(lastReceipt(project).forbidden_words_used, [{ entry: "clear:stack", words: ["plate"] }]);
  assert.ok(calls.some((c) => c.heard.length === 3 && c.heard[1] === "zqx plates vvk"));
});

test("the shipped deck, unapproved, cannot start a live run", async () => {
  const project = fakeProject();
  project.writeDeck(deck.map((c) => ({ ...c, description_approved: false })));
  assert.equal((await start(project, RUN_1)).calls.length, 0);
});
