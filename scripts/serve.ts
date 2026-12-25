// Plays the game in a browser on this computer.
//   node scripts/serve.ts                        offline: a stand-in answers, no key is read
//   node scripts/serve.ts --live                 typed lines go to Sarvam's Prism
//   node scripts/serve.ts --live --microphone    and spoken English goes to Sarvam's Saaras
// Live needs the conditions in src/web/gate.ts, and stops if one is missing.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDeck } from "../src/core/deck.ts";
import type { Environment } from "../src/runner/gate.ts";
import { realSleep } from "../src/sarvam/transport.ts";
import { LOCAL_LIMIT_NOTE, MICRO_INR } from "../src/settings.ts";
import { fileBudget } from "../src/web/budget.ts";
import { checkPlay } from "../src/web/gate.ts";
import { createHandler } from "../src/web/handler.ts";
import type { HandlerOptions } from "../src/web/handler.ts";
import { listen } from "../src/web/listen.ts";
import type { Running } from "../src/web/listen.ts";
import { standIn } from "../src/web/standin.ts";

export type ServeDependencies = {
  root: string;
  env: Environment;
  fetchImpl: typeof fetch; // used only when live
  print: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  open?: typeof listen; // replaced in tests, which may not open a port
};
type Mode = Pick<HandlerOptions, "source" | "transport" | "microphone" | "budget">;

const OFFLINE: Mode = { source: "test_data", microphone: true, transport: { fetchImpl: standIn, key: "offline-stand-in" } };

// Null when live play may not start. The reasons are printed, and nothing is sent.
async function liveMode(deps: ServeDependencies, deck: HandlerOptions["deck"], microphone: boolean): Promise<Mode | null> {
  const { root, env, print, now = Date.now, sleep = realSleep } = deps;
  const { approval, problems } = checkPlay(env, deck, now());
  if (approval !== null) {
    const budget = fileBudget({ root, limits: approval.limits, now, sleep });
    try {
      const spent = await budget.open({ microphone, data_settings_checked: approval.data_settings_checked });
      if (await budget.isOpen()) {
        const inr = (micro: number) => `₹${(micro / MICRO_INR).toFixed(2)}`;
        print(`Live play: ${spent.attempts} of ${approval.limits.attempts} attempts and ${inr(spent.microInr)} of ${inr(approval.limits.budgetMicroInr)} used so far.`);
        print(LOCAL_LIMIT_NOTE);
        return { source: "live", microphone, budget, transport: { fetchImpl: deps.fetchImpl, key: approval.key, sleep } };
      }
      problems.push("The limits for live play are used up, or an earlier reply cost more than was reserved for it");
    } catch (error) {
      problems.push(error instanceof Error && error.message ? error.message : "Another program is using the spending record. If none is running, delete receipts/play/ledger.lock");
    }
  }
  print("Refused. The game did not start, and nothing was sent.");
  for (const problem of problems) print(`  - ${problem}`);
  return null;
}

export async function serve(argv: readonly string[], deps: ServeDependencies): Promise<{ exitCode: number; running: Running | null }> {
  const { root, env, print, open = listen } = deps;
  const stop = (exitCode: number) => ({ exitCode, running: null });
  let flags: { live?: boolean; microphone?: boolean };
  try {
    flags = parseArgs({ args: [...argv], options: { live: { type: "boolean" }, microphone: { type: "boolean" } } }).values;
    if (flags.microphone && !flags.live) throw new Error("mixed");
  } catch {
    print("Use nothing to play offline, --live, or --live --microphone.");
    return stop(2);
  }
  const deck = parseDeck(JSON.parse(readFileSync(join(root, "src", "decks", "cs-ml.json"), "utf8")));
  const mode = flags.live ? await liveMode(deps, deck, flags.microphone === true) : OFFLINE;
  if (mode === null) return stop(2);
  try {
    const running = await open((origin) => createHandler({ root, deck, origin, report: (problem) => print(`Problem: ${problem}`), ...mode }), Number(env.PORT ?? 4180));
    print(`Puriyudha? is ready: ${running.origin}`);
    print(
      mode.source === "live"
        ? `LIVE: what players ${mode.microphone ? "type or say" : "type"} goes to Sarvam. Press Ctrl+C to stop.`
        : "TEST DATA: an offline stand-in is answering, not Sarvam. Press Ctrl+C to stop.",
    );
    return { exitCode: 0, running };
  } catch (error) {
    print((error as NodeJS.ErrnoException).code === "EADDRINUSE" ? "That port is in use. Set PORT to another number." : "The server could not start.");
    return stop(1);
  }
}

if (import.meta.main) {
  const env = { ...process.env };
  delete process.env.SARVAM_API_KEY; // nothing started from here can inherit it
  const { exitCode } = await serve(process.argv.slice(2), { root: resolve(import.meta.dirname, ".."), env, fetchImpl: globalThis.fetch, print: console.log });
  process.exitCode = exitCode;
}
