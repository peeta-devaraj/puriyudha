// The kickoff test. A dry run unless told otherwise.
//   node scripts/spike.ts                 prints the plan, sends nothing
//   node scripts/spike.ts --live --run 1  only the owner runs this
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  MAX_ATTEMPTS_PER_RUN,
  MAX_ATTEMPTS_TOTAL,
  MAX_BODY_BYTES,
  MAX_BUDGET_INR,
  MAX_RUNS,
  MICRO_INR,
  PRICE_INR_PER_MILLION_INPUT_TOKENS,
  ROUGH_BYTES_PER_TOKEN,
  settingsFingerprint,
  TIMEOUT_MS,
} from "../src/config.ts";
import { parseDeck } from "../src/core/deck.ts";
import type { Card, Entry } from "../src/core/types.ts";
import { checkLive } from "../src/runner/gate.ts";
import type { Environment } from "../src/runner/gate.ts";
import { DEFAULT_LIMITS, reservationMicroInr, runProblems, summarise, takeLock } from "../src/runner/ledger.ts";
import { buildPlan, entryProblems, forbiddenWordsUsed, readEntries } from "../src/runner/plan.ts";
import type { PlannedRequest } from "../src/runner/plan.ts";
import { buildReceipt, RUN_2_WARNING, writeReceipt } from "../src/runner/receipt.ts";
import { executeRun } from "../src/runner/run.ts";
import { evaluate } from "../src/runner/score.ts";
import type { Evaluation } from "../src/runner/score.ts";
import { realSleep, toCandidates } from "../src/sarvam/prism.ts";

export type Dependencies = {
  root: string;
  env: Environment;
  fetchImpl: typeof fetch;
  source: "live" | "fake"; // goes into the receipt, so a test can never pass for a real run
  print: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  clock?: () => number;
  now?: () => number;
  timeoutMs?: number;
  shouldStop?: () => boolean;
};

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const rupees = (microInr: number, digits = 2) => `₹${(microInr / MICRO_INR).toFixed(digits)}`;

function pathsIn(root: string) {
  return {
    deck: join(root, "src", "decks", "cs-ml.json"),
    synthetic: join(root, "fixtures", "synthetic.json"),
    owner: join(root, "fixtures", "owner-explanations.json"),
    template: join(root, "fixtures", "owner-explanations.template.json"),
    receipts: join(root, "receipts"),
    ledger: join(root, "receipts", "ledger.jsonl"),
    lock: join(root, "receipts", "run.lock"),
  };
}

function readSmokeLines(path: string): string[] {
  const { smoke_lines } = readJson(path) as { smoke_lines?: unknown };
  if (!Array.isArray(smoke_lines) || smoke_lines.some((line) => typeof line !== "string")) {
    throw new Error("fixtures/synthetic.json has no smoke_lines");
  }
  return smoke_lines;
}

function ownerEntries(path: string): Entry[] | null {
  try {
    return readEntries(readJson(path));
  } catch {
    return null;
  }
}

function currentCommit(root: string): { sha: string; uncommittedChanges: boolean | null } {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { sha: git("rev-parse", "HEAD"), uncommittedChanges: git("status", "--porcelain") !== "" };
  } catch {
    return { sha: "unknown", uncommittedChanges: null };
  }
}

// ---- Dry run ----

function dryRun(deps: Dependencies): number {
  const { print, root } = deps;
  const paths = pathsIn(root);
  const deck = parseDeck(readJson(paths.deck));
  const candidates = toCandidates(deck);
  const smokeLines = readSmokeLines(paths.synthetic);

  // Use the owner's file if it can be planned at all, otherwise the template.
  const owner = ownerEntries(paths.owner);
  let plan: PlannedRequest[] | null = null;
  if (owner) {
    try {
      plan = buildPlan(owner, smokeLines, candidates);
    } catch {
      plan = null;
    }
  }
  const usesOwner = plan !== null;
  plan ??= buildPlan(readEntries(readJson(paths.template)), smokeLines, candidates);

  const count = (kind: string) => plan.filter((r) => r.kind === kind).length;
  const sizes = plan.map((r) => Buffer.byteLength(r.body, "utf8"));
  const likely = sizes.reduce((sum, bytes) => sum + bytes / ROUGH_BYTES_PER_TOKEN, 0) * PRICE_INR_PER_MILLION_INPUT_TOKENS;
  const highest = MAX_ATTEMPTS_PER_RUN * reservationMicroInr(Math.max(...sizes));
  const ceiling = MAX_ATTEMPTS_TOTAL * reservationMicroInr(MAX_BODY_BYTES);

  print("DRY RUN. Nothing is sent and no key is read.");
  print("");
  print("Planned requests");
  print(`  One run:   ${plan.length}  (${count("smoke")} smoke, ${count("clear")} clear, ${count("vague")} vague, ${count("pair")} pair)`);
  print(`  Both runs: ${plan.length * MAX_RUNS}`);
  print("Attempt limits, retries included");
  print(`  One run:   ${MAX_ATTEMPTS_PER_RUN}`);
  print(`  Both runs: ${MAX_ATTEMPTS_TOTAL}`);
  print("Cost before GST");
  print(`  Likely, one run:            ${rupees(likely)}  (guess: one token for every ${ROUGH_BYTES_PER_TOKEN} bytes)`);
  print(`  Likely, both runs:          ${rupees(likely * MAX_RUNS)}`);
  print(`  Most reserved, one run:     ${rupees(highest)}  (${MAX_ATTEMPTS_PER_RUN} attempts at this plan's largest size)`);
  print(`  Most reserved, both runs:   ${rupees(highest * MAX_RUNS)}`);
  print(`  Most reserved at any size:  ${rupees(ceiling)}  (${MAX_ATTEMPTS_TOTAL} attempts at ${MAX_BODY_BYTES} bytes)`);
  print(`  Hard limit, both runs:      ${rupees(MAX_BUDGET_INR * MICRO_INR)}`);
  if (!usesOwner) {
    const why = existsSync(paths.owner) ? "cannot be used yet" : "is missing";
    print(`  The owner's file ${why}, so this uses the template. The cost is a rough estimate.`);
  }

  print("Ledger");
  let healthy = true;
  try {
    const spent = summarise(paths.ledger);
    print(`  Attempts left, both runs: ${Math.max(0, DEFAULT_LIMITS.attemptsTotal - spent.attempts)} of ${DEFAULT_LIMITS.attemptsTotal}`);
    print(`  Budget left, both runs:   ${rupees(Math.max(0, DEFAULT_LIMITS.budgetMicroInr - spent.microInr))} of ${rupees(DEFAULT_LIMITS.budgetMicroInr)}`);
    for (const run of [1, 2] as const) {
      const { attempts, used, status } = spent.runs[run];
      print(`  Run ${run}: ${used ? `used, ${status}` : "not used"}, ${attempts} attempts`);
    }
  } catch (error) {
    healthy = false;
    print(`  ${(error as Error).message}. Live mode will refuse to start.`);
  }

  const approved = deck.filter((card) => card.description_approved).length;
  print("Before a live run");
  print(`  Descriptions approved by the owner: ${approved} of ${deck.length}`);
  const waiting = owner ? entryProblems(owner, deck) : null;
  print(`  Owner's explanations: ${waiting === null ? "no usable file" : waiting.length === 0 ? "ready" : "not ready"}`);
  for (const problem of waiting ?? []) print(`    ${problem}`);
  print(`  Settings fingerprint: ${settingsFingerprint(candidates)}`);
  return healthy ? 0 : 1;
}

// ---- Live run ----

function printEvaluation(evaluation: Evaluation, print: (line: string) => void): void {
  const show = (p: number | null) => (p === null ? "no answer" : p.toFixed(3));
  for (const [title, block] of [["IDEA", evaluation.idea], ["THREE PILES", evaluation.three_piles]] as const) {
    print(`${title}: ${block.verdict}`);
    for (const m of block.marks) print(`  ${m.mark}. ${m.name}: ${m.got} (needs ${m.needs}): ${m.verdict}`);
  }
  print("PAIRS, raw probability of the right concept");
  for (const p of evaluation.pairs) {
    print(`  ${p.card_id.padEnd(14)} ta-en ${show(p.ta_en_probability)}   en ${show(p.en_probability)}`);
  }
  print("OUTCOMES, clear");
  for (const [stage, counts] of Object.entries(evaluation.outcomes.clear)) {
    for (const [language, c] of Object.entries(counts)) print(`  ${stage} ${language}: ${JSON.stringify(c)}`);
  }
  print(`OUTCOMES, vague: ${JSON.stringify(evaluation.outcomes.vague.all_lines)}`);
  print(`OUTCOMES, pair: ${JSON.stringify(evaluation.outcomes.pair.all_lines)}`);
  print(`Errors by kind, rejected replies included: ${JSON.stringify(evaluation.errors_by_kind)}`);
  print(`Genuine abstentions, valid replies only: ${JSON.stringify(evaluation.genuine_abstentions)}`);
}

function refuse(problems: readonly string[], print: (line: string) => void): number {
  print("LIVE MODE REFUSED. Nothing was sent.");
  for (const problem of problems) print(`  ${problem}`);
  return 1;
}

async function liveRun(deps: Dependencies, run: string | undefined, changeNote: string | undefined): Promise<number> {
  const { print, root } = deps;
  const { now = Date.now, sleep = realSleep, random = Math.random, clock = () => performance.now() } = deps;
  const paths = pathsIn(root);

  let deck: Card[];
  let smokeLines: string[];
  try {
    deck = parseDeck(readJson(paths.deck));
    smokeLines = readSmokeLines(paths.synthetic);
  } catch {
    return refuse(["The deck or the synthetic file cannot be read"], print);
  }
  const entries = ownerEntries(paths.owner);
  const { approval, problems } = checkLive({ run, changeNote, env: deps.env, deck, entries });
  if (approval === null || entries === null) return refuse(problems, print);

  const candidates = toCandidates(deck);
  const fingerprint = settingsFingerprint(candidates);
  let plan: PlannedRequest[];
  try {
    plan = buildPlan(entries, smokeLines, candidates); // all 47 are built before the first is sent
  } catch {
    return refuse(["The 47 requests could not be built within the size limits"], print);
  }

  const release = takeLock(paths.lock, now());
  if (release === null) {
    return refuse(["Another run is in progress. If you are sure it is not, delete receipts/run.lock"], print);
  }
  try {
    let ledgerIssues: string[];
    try {
      ledgerIssues = runProblems(summarise(paths.ledger), approval.run, fingerprint);
    } catch (error) {
      ledgerIssues = [(error as Error).message];
    }
    if (ledgerIssues.length > 0) return refuse(ledgerIssues, print);

    const startedAt = now();
    const commit = currentCommit(root);
    print(`Run ${approval.run} started: ${plan.length} requests planned, at most ${approval.limits.attemptsPerRun} attempts.`);
    if (approval.run === 2) print(RUN_2_WARNING);

    const output = await executeRun({
      run: approval.run,
      plan,
      fingerprint,
      key: approval.key,
      limits: approval.limits,
      ledgerPath: paths.ledger,
      timeoutMs: deps.timeoutMs ?? TIMEOUT_MS,
      fetchImpl: deps.fetchImpl,
      sleep,
      random,
      clock,
      now,
      shouldStop: deps.shouldStop,
    });

    const evaluation = evaluate(output.results, candidates);
    let ledger = null;
    try {
      ledger = summarise(paths.ledger);
    } catch {
      // Left as null: the receipt then says the totals are unknown.
    }
    const receipt = buildReceipt({
      run: approval.run,
      source: deps.source,
      commit,
      startedAt,
      fingerprint,
      changeNote: approval.changeNote,
      output,
      evaluation,
      forbiddenWordsUsed: forbiddenWordsUsed(entries, deck),
      ledger,
    });
    const path = writeReceipt(paths.receipts, approval.run, startedAt, receipt);

    print(`Run ${approval.run} ${output.status}${output.stopReason ? `: ${output.stopReason}` : ""}`);
    print(`Attempts ${output.attempts}, retries ${output.retries}`);
    printEvaluation(evaluation, print);
    print(`Receipt: ${path}`);
    return output.status === "complete" ? 0 : 1;
  } finally {
    release();
  }
}

export async function main(argv: readonly string[], deps: Dependencies): Promise<number> {
  let flags: { live?: boolean; run?: string; "change-note"?: string };
  try {
    flags = parseArgs({
      args: [...argv],
      options: { live: { type: "boolean" }, run: { type: "string" }, "change-note": { type: "string" } },
    }).values;
  } catch {
    deps.print('Unknown option. Use nothing for a dry run, or --live --run 1, or --live --run 2 --change-note "what changed".');
    return 2;
  }
  return flags.live === true ? liveRun(deps, flags.run, flags["change-note"]) : dryRun(deps);
}

if (import.meta.main) {
  let stopRequested = false;
  // Ctrl+C once: finish the current request, write the receipt, release the lock.
  process.once("SIGINT", () => {
    stopRequested = true;
  });
  process.exitCode = await main(process.argv.slice(2), {
    root: resolve(import.meta.dirname, ".."),
    env: process.env,
    fetchImpl: globalThis.fetch,
    source: "live",
    print: console.log,
    shouldStop: () => stopRequested,
  });
}
