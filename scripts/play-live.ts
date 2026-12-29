// Play with your own Sarvam key, in one command:
//   npm run live
// It asks three things, then starts scripts/serve.ts --live. Every condition there still
// holds. The key is typed hidden, stays in this program's memory and goes only to Sarvam.
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import type { Readable } from "node:stream";
import type { Environment } from "../src/runner/gate.ts";
import { PLAY_MAX_ATTEMPTS, PLAY_MAX_BUDGET_INR } from "../src/settings.ts";
import { serve } from "./serve.ts";

const USUAL_QUESTIONS = 60; // about ten rounds
const MOST_PER_QUESTION_INR = 0.025; // the most set aside for one question, see docs/PLAY.md

export type Ask = (question: string, isHidden?: boolean) => Promise<string>;

// The settings serve.ts needs, or null when the answers don't allow a start.
export async function askForLive(ask: Ask, print: (line: string) => void, env: Environment, now: number): Promise<Environment | null> {
  const stop = (why: string) => (print(`${why} Nothing was sent.`), null);
  print("Puriyudha? with the real Sarvam Prism, using your own key.");
  print("What players type goes to Sarvam. One question costs about ₹0.002, by our estimate.");
  const key = env.SARVAM_API_KEY ?? (await ask("Sarvam key (it stays hidden): ", true)).trim();
  if (key === "") return stop("No key was given.");

  const looked = (await ask("Have you looked at what your Sarvam account keeps, in its data settings? (yes/no) ")).trim();
  if (!/^y(es)?$/i.test(looked)) return stop("Please look there first, then start this again.");

  const typed = (await ask(`How many questions may be sent in all? Enter for ${USUAL_QUESTIONS}, at most ${PLAY_MAX_ATTEMPTS}: `)).trim();
  const questions = typed === "" ? USUAL_QUESTIONS : /^\d{1,4}$/.test(typed) ? Number(typed) : 0;
  if (questions < 1 || questions > PLAY_MAX_ATTEMPTS) return stop(`That has to be a whole number from 1 to ${PLAY_MAX_ATTEMPTS}.`);

  const rupees = Math.min(PLAY_MAX_BUDGET_INR, Math.ceil(questions * MOST_PER_QUESTION_INR));
  print(`It stops by itself after ${questions} questions or ₹${rupees}. Both count over every start in this folder.`);
  return {
    ...env,
    SARVAM_API_KEY: key,
    APPROVED_PLAY_ATTEMPTS: String(questions),
    APPROVED_PLAY_BUDGET_INR: String(rupees),
    PLAY_DATA_SETTINGS_CHECKED: new Date(now).toISOString().slice(0, 10),
  };
}

// Asks in the terminal. While something hidden is typed, nothing is shown.
export function terminal(input: Readable, shown: Writable): { ask: Ask; close: () => void } {
  let isHidden = false;
  const output = new Writable({ write: (chunk, _encoding, done) => (isHidden || shown.write(chunk), done()) });
  const lines = createInterface({ input, output, terminal: true });
  return {
    close: () => lines.close(),
    ask: async (question, hide = false) => {
      const answer = lines.question(question);
      isHidden = hide;
      try {
        return await answer;
      } finally {
        if (hide) shown.write("\n");
        isHidden = false;
      }
    },
  };
}

if (import.meta.main) {
  const env = { ...process.env };
  delete process.env.SARVAM_API_KEY; // nothing started from here can inherit it
  if (!process.stdin.isTTY) {
    console.log("Run this in a terminal, because it asks for your key.");
    process.exitCode = 2;
  } else {
    const { ask, close } = terminal(process.stdin, process.stdout);
    const answers = await askForLive(ask, console.log, env, Date.now()).catch(() => (console.log("\nStopped. Nothing was sent."), null));
    close();
    if (answers === null) process.exitCode = 2;
    else process.exitCode = (await serve(["--live"], { root: resolve(import.meta.dirname, ".."), env: answers, fetchImpl: globalThis.fetch, print: console.log })).exitCode;
  }
}
