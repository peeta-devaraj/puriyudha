// The speech test. With no options it prints the plan and sends nothing.
//   node scripts/speech.ts                             dry run: plan, clips, limits
//   node scripts/speech.ts --convert                   turn recordings into clips, offline
//   node scripts/speech.ts --live --stage hear         clips to Saaras, raw transcripts to Prism
//   node scripts/speech.ts --review                    show the corrections, offline
//   node scripts/speech.ts --live --stage corrected    only the changed transcripts to Prism
// With --computer-voices, all of these run the separate check on computer-made clips:
//   node scripts/speech.ts --computer-voices --make    let Windows' voices read the lines, offline
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDeck } from "../src/core/deck.ts";
import type { Card } from "../src/core/types.ts";
import { currentCommit } from "../src/runner/commit.ts";
import type { Environment } from "../src/runner/gate.ts";
import { reservationMicroInr, takeLock } from "../src/runner/ledger.ts";
import { buildBeliefRequest, realSleep, toCandidates } from "../src/sarvam/prism.ts";
import {
  CLIP_MAX_SECONDS,
  HEAR_TIMEOUT_MS,
  MAX_LINE_CHARACTERS,
  MICRO_INR,
  SPEECH_CONCEPTS,
  SPOKEN_WORDS_NOTES,
  TIMEOUT_MS,
} from "../src/settings.ts";
import { checkSpeech } from "../src/speech/gate.ts";
import { audioMicroInr, continuationProblems, SPEECH_LIMIT_NOTE, summariseSpeech } from "../src/speech/ledger.ts";
import type { Binding } from "../src/speech/ledger.ts";
import { clipSlots, hearJobs, takeLabel, takes } from "../src/speech/plan.ts";
import { buildSpeechReceipt, clipHashes, speechFingerprint, writeSpeechReceipt } from "../src/speech/receipt.ts";
import { executeStage, fixedLines, heardTexts, requestFor } from "../src/speech/run.ts";
import type { Clips } from "../src/speech/run.ts";
import { evaluateSpeech } from "../src/speech/score.ts";
import type { SpeechEvaluation } from "../src/speech/score.ts";
import { readSheet, writeSheet } from "../src/speech/sheet.ts";
import { readStore, writeStore } from "../src/speech/store.ts";
import type { Store } from "../src/speech/store.ts";
import { frozenProblems, limitsFor, readVoiceScript, scriptHash, speakOnWindows, VOICES } from "../src/speech/voices.ts";
import type { SpeakJob, Voices } from "../src/speech/voices.ts";
import { cleanClip, ClipRefused } from "../src/speech/wav.ts";
import type { Clip } from "../src/speech/wav.ts";

export type SpeechDependencies = {
  root: string;
  env: Environment;
  fetchImpl: typeof fetch;
  source: "live" | "fake"; // goes into the receipt, so a test can never pass for a real run
  print: (line: string) => void;
  convert: (from: string, to: string) => void;
  speak?: (jobs: readonly SpeakJob[]) => void;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  clock?: () => number;
  now?: () => number;
  timeoutMs?: number;
  shouldStop?: () => boolean;
};

const rupees = (microInr: number) => `₹${(microInr / MICRO_INR).toFixed(2)}`;

export function speechPaths(root: string, voices: Voices = "human") {
  const mine = join(root, "speech-private", VOICES[voices].folder);
  const receipts = join(root, "receipts", VOICES[voices].folder);
  return {
    deck: join(root, "src", "decks", "cs-ml.json"),
    script: join(root, "fixtures", "computer-voices.json"),
    frozen: join(root, "fixtures", "computer-voices.frozen.json"),
    recordings: join(mine, "recordings"),
    clips: join(mine, "clips"),
    store: join(mine, "results.json"),
    sheet: join(mine, "transcripts.txt"),
    receipts,
    ledger: join(receipts, "speech-ledger.jsonl"),
    lock: join(root, "receipts", "run.lock"), // shared by every test: one run at a time
  };
}

const readDeck = (path: string): Card[] => parseDeck(JSON.parse(readFileSync(path, "utf8")));

function readClips(folder: string): { clips: Clips; problems: string[] } {
  const clips = new Map<string, Clip>();
  const problems: string[] = [];
  for (const { name } of clipSlots()) {
    const path = join(folder, `${name}.wav`);
    if (!existsSync(path)) {
      problems.push(`${name}.wav is missing`);
      continue;
    }
    try {
      clips.set(name, cleanClip(readFileSync(path)));
    } catch (error) {
      problems.push(`${name}.wav: ${error instanceof ClipRefused ? error.reason : "it cannot be read"}`);
    }
  }
  return { clips, problems };
}

// What this run would be fixed to, and whether it is the set that was frozen for it.
function bind(paths: ReturnType<typeof speechPaths>, voices: Voices, words: Binding["words"], deck: readonly Card[], clips: Clips) {
  const binding: Binding = { words, fingerprint: speechFingerprint(deck, voices), clip_sha256s: clipHashes(clips) };
  if (voices === "human") return { binding, problems: [] };
  try {
    binding.script_sha256 = scriptHash(readVoiceScript(paths.script));
  } catch (error) {
    return { binding: null, problems: [(error as Error).message] };
  }
  return { binding, problems: frozenProblems(paths.frozen, binding.script_sha256, binding.clip_sha256s) };
}

function refuse(problems: readonly string[], print: (line: string) => void): number {
  print("Refused. Nothing was sent.");
  for (const problem of problems) print(`  - ${problem}`);
  return 2;
}

// ---- Dry run ----

function dryRun({ root, print }: SpeechDependencies, voices: Voices): number {
  const paths = speechPaths(root, voices);
  const limits = limitsFor(voices);
  const deck = readDeck(paths.deck);
  const candidates = toCandidates(deck);
  const jobs = hearJobs();
  const { clips, problems } = readClips(paths.clips);
  const secondsOf = (name: string) => clips.get(name)?.seconds ?? CLIP_MAX_SECONDS;
  const seconds = jobs.reduce((sum, job) => sum + Math.ceil(secondsOf(job.slot.name)), 0);
  const hearing = jobs.reduce((sum, job) => sum + audioMicroInr(secondsOf(job.slot.name)), 0);
  const longest = Array.from({ length: 2 }, () => "x".repeat(MAX_LINE_CHARACTERS));
  const decision = reservationMicroInr(Buffer.byteLength(buildBeliefRequest(longest, candidates), "utf8"));

  print(`DRY RUN of the ${VOICES[voices].title.toLowerCase()}. Nothing is sent and no key is read.`);
  if (voices === "computer") print(VOICES.computer.note);
  print("");
  print(`Concepts: ${SPEECH_CONCEPTS.join(", ")}`);
  print("Planned requests");
  for (const mode of ["codemix", "translate", "transcribe"] as const) {
    const language = mode === "transcribe" ? "English" : "Tamil-English";
    print(`  Saaras, ${mode}: ${jobs.filter((job) => job.mode === mode).length}  (${language} clips)`);
  }
  print(`  Prism, transcripts as heard: ${takes().length}`);
  print(`  Prism, corrected transcripts: up to ${takes().length}, only the changed ones`);
  print(`  Total: up to ${jobs.length + takes().length * 2}`);
  print("codemix and translate get the same bytes of every Tamil-English clip.");
  print("Sent with a clip: the sound, the model, the mode and the language spoken. Nothing else.");
  print("Limits for every stage together, retries included");
  print(`  Attempts: ${limits.attempts}`);
  print(`  Local limit: ${rupees(limits.budgetMicroInr)}  (proposed, waiting for the owner's approval)`);
  print(`  Most this plan reserves without retries, before GST: ${rupees(hearing + decision * takes().length * 2)}`);
  print(`    Hearing ${rupees(hearing)} for ${seconds} s of sound, deciding ${rupees(decision * takes().length * 2)}`);
  print(`  ${SPEECH_LIMIT_NOTE}`);

  let healthy = true;
  print("Speech ledger");
  try {
    const spent = summariseSpeech(paths.ledger);
    print(`  Attempts left: ${Math.max(0, limits.attempts - spent.attempts)} of ${limits.attempts}`);
    print(`  Local limit left: ${rupees(Math.max(0, limits.budgetMicroInr - spent.microInr))} of ${rupees(limits.budgetMicroInr)}`);
    if (problems.length === 0) {
      const { binding, problems: unfrozen } = bind(paths, voices, spent.bound?.words ?? "ai-assisted-development", deck, clips);
      if (voices === "computer" && unfrozen.length === 0) print("  The script and all 16 clips are the frozen ones");
      const changed = [...unfrozen, ...(binding ? continuationProblems(paths.ledger, binding) : [])];
      for (const problem of changed) print(`  ${problem}`);
      if (changed.length > 0) print("  Live mode will refuse to start.");
      healthy = changed.length === 0;
    }
  } catch (error) {
    healthy = false;
    print(`  ${(error as Error).message}. Live mode will refuse to start.`);
  }
  print(`Clips ready: ${clips.size} of ${clipSlots().length}`);
  for (const problem of problems) print(`  ${problem}`);
  return healthy ? 0 : 1;
}

// ---- Offline helpers ----

// Any recording ffmpeg can read becomes a plain WAV with its titles and dates left out.
function convertRecordings({ root, print, convert }: SpeechDependencies, voices: Voices): number {
  const paths = speechPaths(root, voices);
  const files = existsSync(paths.recordings) ? readdirSync(paths.recordings) : [];
  mkdirSync(paths.clips, { recursive: true });
  let failed = 0;
  for (const { name } of clipSlots()) {
    const matches = files.filter((file) => file.slice(0, file.lastIndexOf(".")).toLowerCase() === name);
    if (matches.length !== 1) {
      failed++;
      print(`${name}: ${matches.length === 0 ? "no recording" : "more than one recording"}`);
      continue;
    }
    const target = join(paths.clips, `${name}.wav`);
    try {
      convert(join(paths.recordings, matches[0]), target);
      print(`${name}: ${cleanClip(readFileSync(target)).seconds.toFixed(1)} s, ready`);
    } catch (error) {
      failed++;
      print(`${name}: ${error instanceof ClipRefused ? error.reason : "could not be converted"}`);
    }
  }
  return failed === 0 ? 0 : 1;
}

// The clips for the computer-voice check. Once one was sent they are never made again.
function makeClips(deps: SpeechDependencies): number {
  const { root, print, speak } = deps;
  const paths = speechPaths(root, "computer");
  try {
    if (summariseSpeech(paths.ledger).attempts > 0) {
      print("Nothing was made: the first request was already sent, so these clips stay as they are.");
      return 2;
    }
    const { voices, lines } = readVoiceScript(paths.script);
    mkdirSync(paths.recordings, { recursive: true });
    speak!(clipSlots().map(({ name, language }) => ({ voice: voices[language], text: lines[name], path: join(paths.recordings, `${name}.wav`) })));
  } catch (error) {
    print(`No clips were made. ${error instanceof Error && error.name === "LedgerDamaged" ? error.message : "This needs Windows with the two voices named in fixtures/computer-voices.json"}.`);
    return 1;
  }
  return convertRecordings(deps, "computer");
}

function heardByTake(clips: Clips, store: Store) {
  const all = takes().map((take) => ({ take, heard: heardTexts(take, clips, store) }));
  return all.every(({ heard }) => heard.every((text) => text !== null)) ? (all as { take: (typeof all)[number]["take"]; heard: string[] }[]) : null;
}

function readFixed(path: string, clips: Clips, store: Store): { fixed: string[][] | null; problems: string[] } {
  const heard = heardByTake(clips, store);
  if (heard === null) return { fixed: null, problems: ["Not every clip has a transcript yet. Run --stage hear first"] };
  if (!existsSync(path)) return { fixed: null, problems: ["transcripts.txt is missing"] };
  return readSheet(readFileSync(path, "utf8"), heard);
}

function review({ root, print }: SpeechDependencies, voices: Voices): number {
  const paths = speechPaths(root, voices);
  const read = voices === "computer" ? readVoiceScript(paths.script).lines : null;
  const { clips } = readClips(paths.clips);
  const deck = readDeck(paths.deck);
  const store = readStore(paths.store);
  const { fixed, problems } = readFixed(paths.sheet, clips, store);
  if (fixed === null) {
    print("The sheet cannot be used yet. Nothing was sent.");
    for (const problem of problems) print(`  - ${problem}`);
    return 2;
  }
  let changed = 0;
  takes().forEach((take, i) => {
    const heard = heardTexts(take, clips, store) as string[];
    const differs = heard.some((text, n) => text !== fixed[i][n]);
    if (differs) changed++;
    const lines = fixedLines(take, fixed, deck)!.lines;
    const tooLong = lines.length > 0 && requestFor(lines, toCandidates(deck)) === null;
    print(`${takeLabel(take)}: ${tooLong ? "too long for her, would count as a miss" : differs ? "corrected, would be sent again" : "unchanged, not sent again"}`);
    heard.forEach((text, n) => {
      if (read) print(`  read  ${n + 1}: ${read[`${take.concept}.${take.language}.${n + 1}`]}`);
      print(`  heard ${n + 1}: ${text}`);
      if (text !== fixed[i][n]) print(`  fixed ${n + 1}: ${fixed[i][n]}`);
    });
  });
  print(`Transcripts corrected: ${changed} of ${takes().length}. This text is private: don't paste it anywhere public.`);
  return 0;
}

// ---- Live ----

function printEvaluation(e: SpeechEvaluation, print: (line: string) => void): void {
  const show = (counts: SpeechEvaluation["as_heard"]) =>
    Object.entries(counts).forEach(([name, c]) => {
      if (c) print(`  ${name.replaceAll("_", " ")}: ${c.right_first} of ${c.of} right first, ${c.right_and_locked} locked${c.too_long ? `, ${c.too_long} too long for her` : ""}${c.unknown ? `, ${c.unknown} not decided` : ""}`);
    });
  print("Right concept ranked first, transcripts as heard");
  show(e.as_heard);
  if (e.clips_corrected !== null) {
    print("After correcting by hand");
    show(e.after_correction);
    print(`  Clips corrected: ${e.clips_corrected}. Takes where that changed the top guess: ${e.takes_where_correction_changed_the_top}`);
  }
  print("Time to hear one clip, ms");
  for (const [mode, t] of Object.entries(e.hearing_ms)) print(`  ${mode}: median ${t.p50 ?? "none"}, slowest ${t.slowest ?? "none"}`);
  print(`Time to decide, ms: median ${e.deciding_ms.p50 ?? "none"}, slowest ${e.deciding_ms.slowest ?? "none"}`);
  print(`Pass mark: ${e.pass_mark}`);
  if (e.verdict === null) return;
  print(`  English: ${e.verdict.english}`);
  print(`  Tamil-English, better mode: ${e.verdict.tamil_english_better_mode}`);
}

async function live(deps: SpeechDependencies, stageFlag: string | undefined, voices: Voices): Promise<number> {
  const { root, print } = deps;
  const { now = Date.now, sleep = realSleep, random = Math.random, clock = () => performance.now() } = deps;
  const paths = speechPaths(root, voices);
  const { approval, problems } = checkSpeech(stageFlag, deps.env, now(), voices);

  let deck: Card[] = [];
  let store: Store = { heard: [], decided: [] };
  try {
    deck = readDeck(paths.deck);
    if (deck.some((card) => card.description_approved !== true)) problems.push("Not every description is approved");
    store = readStore(paths.store);
  } catch {
    problems.push("The deck or the private results file cannot be read");
  }
  const { clips, problems: clipProblems } = readClips(paths.clips);
  problems.push(...clipProblems);
  // Looked at before the sheet: a changed clip has no transcript, and that would hide the reason.
  const { binding, problems: unfrozen } = approval !== null && deck.length > 0 && clipProblems.length === 0
    ? bind(paths, voices, approval.words, deck, clips)
    : { binding: null, problems: [] };
  const changed = [...unfrozen, ...(binding === null ? [] : continuationProblems(paths.ledger, binding))];
  problems.push(...changed);
  let fixed: string[][] | null = null;
  if (stageFlag === "corrected" && clipProblems.length === 0 && changed.length === 0) {
    const sheet = readFixed(paths.sheet, clips, store);
    fixed = sheet.fixed;
    problems.push(...sheet.problems);
  }
  if (approval === null || binding === null || problems.length > 0) return refuse(problems, print);
  const { stage, limits, words, data_settings_checked } = approval;

  const release = takeLock(paths.lock, now());
  if (release === null) return refuse(["Another run is in progress. If you are sure it is not, delete receipts/run.lock"], print);
  try {
    const since = continuationProblems(paths.ledger, binding); // again, now that nobody else can write
    if (since.length > 0) return refuse(since, print);

    const candidates = toCandidates(deck);
    const identity = { ...binding, data_settings_checked };
    const startedAt = now();
    const commit = currentCommit(root);
    print(`${VOICES[voices].title}, stage "${stage}" started. At most ${limits.attempts} attempts in total.`);
    if (voices === "computer") print(VOICES.computer.note);
    print(`Words: ${words}. ${SPOKEN_WORDS_NOTES[words]}`);
    print(`Local limit: ${rupees(limits.budgetMicroInr)}. ${SPEECH_LIMIT_NOTE}`);
    const output = await executeStage({
      stage,
      clips,
      store,
      save: () => writeStore(paths.store, store),
      fixed,
      deck,
      candidates,
      identity,
      key: approval.key,
      limits,
      ledgerPath: paths.ledger,
      hearTimeoutMs: deps.timeoutMs ?? HEAR_TIMEOUT_MS,
      decideTimeoutMs: deps.timeoutMs ?? TIMEOUT_MS,
      fetchImpl: deps.fetchImpl,
      sleep,
      random,
      clock,
      now,
      shouldStop: deps.shouldStop,
    });

    let evaluation: SpeechEvaluation | null = null;
    try {
      evaluation = evaluateSpeech(clips, store, fixed, deck, candidates, voices);
    } catch {
      output.status = "incomplete"; // the receipt still gets written, without results
      output.stopReason ??= "the results could not be worked out";
    }
    let ledger = null;
    try {
      ledger = summariseSpeech(paths.ledger);
    } catch {
      // Left as null: the receipt then says the totals are unknown.
    }
    const receipt = buildSpeechReceipt({ stage, source: deps.source, voices, commit, startedAt, identity, limits, clips, output, evaluation, ledger });
    const path = writeSpeechReceipt(paths.receipts, stage, startedAt, receipt);

    print(`Stage "${stage}" ${output.status}${output.stopReason ? `: ${output.stopReason}` : ""}. Requests ${receipt.this_stage.requests}, attempts ${receipt.this_stage.attempts}.`);
    if (evaluation !== null) printEvaluation(evaluation, print);
    print(`Receipt: ${path}`);
    const heard = heardByTake(clips, store);
    if (stage === "hear" && heard !== null) {
      if (existsSync(paths.sheet)) print(`${paths.sheet} already exists, so it was left alone.`);
      else {
        writeFileSync(paths.sheet, writeSheet(heard.map(({ take, heard: texts }) => ({ take, heard: texts, fixed: texts }))));
        print(`Next: correct ${paths.sheet}, then run --review.`);
      }
    }
    return output.status === "complete" ? 0 : 1;
  } finally {
    release();
  }
}

export async function main(argv: readonly string[], deps: SpeechDependencies): Promise<number> {
  let flags: { live?: boolean; stage?: string; convert?: boolean; review?: boolean; make?: boolean; "computer-voices"?: boolean };
  try {
    flags = parseArgs({
      args: [...argv],
      options: { live: { type: "boolean" }, stage: { type: "string" }, convert: { type: "boolean" }, review: { type: "boolean" }, make: { type: "boolean" }, "computer-voices": { type: "boolean" } },
    }).values;
    if ([flags.live, flags.convert, flags.review, flags.make].filter(Boolean).length > 1 || (flags.stage !== undefined && !flags.live) || (flags.make && !flags["computer-voices"])) throw new Error("mixed");
  } catch {
    deps.print("Use nothing for a dry run, --convert, --review, or --live --stage hear, or --live --stage corrected. Add --computer-voices for the separate check, which also has --make.");
    return 2;
  }
  const voices: Voices = flags["computer-voices"] ? "computer" : "human";
  if (flags.make) return makeClips(deps);
  if (flags.live) return live(deps, flags.stage, voices);
  if (flags.convert) return convertRecordings(deps, voices);
  return flags.review ? review(deps, voices) : dryRun(deps, voices);
}

if (import.meta.main) {
  let stopRequested = false;
  // Ctrl+C once: finish the current request, write the receipt, release the lock.
  process.once("SIGINT", () => {
    stopRequested = true;
  });
  const wav = ["-map", "0:a:0", "-map_metadata", "-1", "-fflags", "+bitexact", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"];
  process.exitCode = await main(process.argv.slice(2), {
    root: resolve(import.meta.dirname, ".."),
    env: process.env,
    fetchImpl: globalThis.fetch,
    source: "live",
    print: console.log,
    convert: (from, to) => void execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", from, ...wav, to], { stdio: "ignore" }),
    speak: speakOnWindows,
    shouldStop: () => stopRequested,
  });
}
