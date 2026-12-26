// Lets Sarvam's Bulbul speak her lines, once. With no options it prints the plan and sends nothing.
//   node scripts/her-voice.ts                                   dry run: lines, cost, what is missing
//   node scripts/her-voice.ts --live --try                      one line in each voice, to choose from
//   node scripts/her-voice.ts --live --voice ishita_en_stories  every line that voice hasn't spoken yet
// Live needs SARVAM_API_KEY and HER_VOICE_BUDGET_INR. It sends her own lines and nothing else.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDeck } from "../src/core/deck.ts";
import { everyClip } from "../src/core/doll.ts";
import type { Environment } from "../src/runner/gate.ts";
import { takeLock } from "../src/runner/ledger.ts";
import { LedgerDamaged, LimitReached, timeInIst } from "../src/runner/limits.ts";
import { ProviderError, realSleep } from "../src/sarvam/transport.ts";
import { HER_VOICE_MAX_ATTEMPTS, HER_VOICE_MAX_BUDGET_INR, LOCAL_LIMIT_NOTE, MAX_ERRORS_IN_A_ROW, MICRO_INR, MIN_GAP_MS, SPEAK_MODEL, SPEAK_TIMEOUT_MS, SPEAK_VOICES, STOP_STATUSES } from "../src/settings.ts";
import { buildSpeakRequest, callBulbul } from "../src/speech/bulbul.ts";
import { hashOf, herVoice, readRecordings, reserveAttempt, speakMicroInr, spentOnVoice, voicePaths } from "../src/speech/her-voice.ts";

export type VoiceDependencies = {
  root: string;
  env: Environment;
  fetchImpl: typeof fetch;
  source: "live" | "fake"; // goes into the list, so a test can never pass for real recordings
  print: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};
type Job = { clip: string; voice: string; text: string };
const SAMPLE = "revised.dynamic_programming"; // the line in which she changes her mind
const rupees = (microInr: number) => `₹${(microInr / MICRO_INR).toFixed(2)}`;
const costOf = (jobs: readonly { text: string }[]) => jobs.reduce((sum, { text }) => sum + speakMicroInr(text), 0);

export async function main(argv: readonly string[], deps: VoiceDependencies): Promise<number> {
  const { root, env, print, now = Date.now, sleep = realSleep } = deps;
  const refuse = (problems: readonly string[]) => {
    print("Refused. Nothing was sent.");
    for (const problem of problems) print(`  - ${problem}`);
    return 2;
  };
  let flags: { live?: boolean; try?: boolean; voice?: string };
  try {
    flags = parseArgs({ args: [...argv], options: { live: { type: "boolean" }, try: { type: "boolean" }, voice: { type: "string" } } }).values;
    if (flags.live ? Boolean(flags.try) === (flags.voice !== undefined) : flags.try || flags.voice !== undefined) throw new Error("mixed");
  } catch {
    print("Use nothing for a dry run, --live --try, or --live --voice and one of the voices.");
    return 2;
  }
  const paths = voicePaths(root);
  const deck = parseDeck(JSON.parse(readFileSync(join(root, "src", "decks", "cs-ml.json"), "utf8")));
  const lines = everyClip(deck);
  const sample = lines.find(({ clip }) => clip === SAMPLE)!;
  const samples: Job[] = SPEAK_VOICES.map((voice) => ({ ...sample, voice }));

  if (!flags.live) {
    print("DRY RUN of her voice. Nothing is sent and no key is read.");
    print(`Lines she has: ${lines.length}, ${lines.reduce((sum, { text }) => sum + [...text].length, 0)} characters. Sent: her own lines, the voice and the sound format. Never a player's words.`);
    print(`To choose a voice: ${samples.length} requests, ${rupees(costOf(samples))} set aside. Then every line: ${lines.length} requests, ${rupees(costOf(lines))} set aside.`);
    print(`The most that can be approved: ${HER_VOICE_MAX_ATTEMPTS} attempts and ${rupees(HER_VOICE_MAX_BUDGET_INR * MICRO_INR)} in total, retries included. ${LOCAL_LIMIT_NOTE}`);
    print(`Recordings ready: ${herVoice(root, deck).size} of ${lines.length}`);
    try {
      const spent = spentOnVoice(root);
      print(`Used so far: ${spent.attempts} attempts, ${rupees(spent.microInr)}`);
      return 0;
    } catch (error) {
      print(`${(error as Error).message}. Live mode will refuse to start.`);
      return 1;
    }
  }

  const problems: string[] = [];
  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");
  const approved = env.HER_VOICE_BUDGET_INR ?? "";
  const budget = /^\d+(\.\d+)?$/.test(approved) ? Number(approved) : 0;
  if (!(budget > 0 && budget <= HER_VOICE_MAX_BUDGET_INR)) problems.push(`HER_VOICE_BUDGET_INR must be above 0 and no more than ${HER_VOICE_MAX_BUDGET_INR}`);
  if (flags.voice !== undefined && !SPEAK_VOICES.includes(flags.voice)) problems.push(`The voice must be one of ${SPEAK_VOICES.join(", ")}`);
  if (problems.length > 0) return refuse(problems);

  const release = takeLock(paths.lock, now());
  if (release === null) return refuse(["Another run is in progress. If you are sure it is not, delete receipts/run.lock"]);
  try {
    const limits = { attempts: HER_VOICE_MAX_ATTEMPTS, budgetMicroInr: Math.floor(budget * MICRO_INR) };
    const ready = herVoice(root, deck, flags.voice);
    const jobs: Job[] = flags.try ? samples : lines.filter(({ clip }) => !ready.has(clip)).map((line) => ({ ...line, voice: flags.voice! }));
    const before = spentOnVoice(root);
    print(`${jobs.length} lines to speak, ${rupees(costOf(jobs))} set aside for them. Used before: ${rupees(before.microInr)} of ${rupees(limits.budgetMicroInr)}.`);
    const recordings = readRecordings(root) ?? { note: "", model: SPEAK_MODEL, source: deps.source, clips: {} };
    recordings.note = "Her lines, spoken by Sarvam Bulbul, an AI voice. Made by scripts/her-voice.ts.";
    recordings.source = deps.source;

    // The recording is on disk before the list names it, so stopping halfway loses nothing.
    const keep = ({ clip, voice, text }: Job, sound: Buffer) => {
      mkdirSync(flags.try ? paths.samples : paths.folder, { recursive: true });
      if (flags.try) return writeFileSync(join(paths.samples, `${voice}.mp3`), sound);
      writeFileSync(join(paths.folder, `${clip}.mp3`), sound);
      recordings.clips[clip] = { text, voice, sha256: hashOf(sound), made_at: timeInIst(now()) };
      writeFileSync(paths.list, `${JSON.stringify(recordings, null, 1)}\n`);
    };

    let [made, failedInARow, startedAt] = [0, 0, -Infinity];
    let stopped: string | null = null;
    for (const job of jobs) {
      await sleep(Math.max(0, startedAt + MIN_GAP_MS - now()));
      startedAt = now();
      try {
        const sound = await callBulbul(buildSpeakRequest(job.text, job.voice), { fetchImpl: deps.fetchImpl, key, timeoutMs: deps.timeoutMs ?? SPEAK_TIMEOUT_MS, sleep, beforeAttempt: () => reserveAttempt(root, limits, job, now()) });
        keep(job, sound);
        made++;
        failedInARow = 0;
        print(`  ${made} of ${jobs.length}  ${flags.try ? job.voice : job.clip}`);
      } catch (error) {
        if (error instanceof LimitReached || error instanceof LedgerDamaged) stopped = error.message;
        else if (!(error instanceof ProviderError)) throw error;
        else {
          print(`  no recording of ${job.clip}: ${error.message}`);
          failedInARow++;
          if (error.seatBudgetExhausted || STOP_STATUSES.includes(error.status ?? 0)) stopped = "Sarvam refused the request, so the next would fail too";
          else if (failedInARow >= MAX_ERRORS_IN_A_ROW) stopped = `${failedInARow} failures in a row`;
        }
        if (stopped) break;
      }
    }
    if (stopped) print(`Stopped: ${stopped}.`);
    const spent = spentOnVoice(root);
    print(`${made} of ${jobs.length} made. Used in total: ${spent.attempts} attempts, ${rupees(spent.microInr)} set aside.`);
    if (flags.try) print(`Listen to them in ${paths.samples}`);
    else if (made < jobs.length) print("The same command again makes only the missing ones.");
    return made === jobs.length ? 0 : 1;
  } catch (error) {
    if (!(error instanceof LedgerDamaged)) throw error;
    return refuse([error.message]);
  } finally {
    release();
  }
}

if (import.meta.main) {
  const env = { ...process.env };
  delete process.env.SARVAM_API_KEY; // nothing started from here can inherit it
  process.exitCode = await main(process.argv.slice(2), { root: resolve(import.meta.dirname, ".."), env, fetchImpl: globalThis.fetch, source: "live", print: console.log });
}
