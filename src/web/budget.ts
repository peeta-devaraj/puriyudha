// What live play may spend. Every attempt is reserved in one file before it is sent,
// typed lines and speech alike. The file is shared by every player, every restart and
// every copy of the server in this folder. It holds amounts and times, never a line,
// a transcript or a key. The amounts are estimates. Sarvam does not enforce them.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appendChain, LedgerDamaged, readChain, timeInIst } from "../runner/chain.ts";
import type { Chained, ChainRules } from "../runner/chain.ts";
import { costMicroInr, LimitReached, reservationMicroInr, takeLock } from "../runner/ledger.ts";
import { MAX_BODY_BYTES, PLAY_ATTEMPTS_PER_MINUTE } from "../settings.ts";
import { speechAmount } from "../speech/ledger.ts";
import type { SpeechCall, SpeechLimits } from "../speech/ledger.ts";

export type Budget = {
  reserve: (call: SpeechCall) => Promise<number>; // throws when the attempt may not be sent
  settle: (reservation: number, inputTokens: number) => Promise<void>;
  isOpen: () => Promise<boolean>; // whether one more typed line of any size would fit
};
// Offline nothing is spent, so nothing is counted.
export const NOTHING_TO_SPEND: Budget = { reserve: async () => 0, settle: async () => {}, isOpen: async () => true };

export class TooBusy extends Error {}
export class BudgetUnavailable extends Error {} // another process holds the file and won't let go

export type Opening = { attempts_allowed: number; budget_micro_inr: number; microphone: boolean; data_settings_checked: string };
type PlayEvent =
  | ({ type: "open" } & Opening)
  | ({ type: "reserve"; micro_inr: number } & SpeechCall)
  | { type: "settle"; reservation: number; input_tokens: number; micro_inr: number };
type PlayRecord = PlayEvent & Chained;

const isAmount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

function check(record: PlayRecord, earlier: readonly PlayRecord[], settled: Set<number>): void {
  const bad = (what: string) => new LedgerDamaged(`line ${earlier.length + 1} ${what}`);
  if (Number.isNaN(Date.parse(record.at))) throw bad("has no time");
  if (record.type !== "open" && earlier.length === 0) throw bad("comes before live play was opened");
  switch (record.type) {
    case "open":
      if (!isAmount(record.attempts_allowed) || !isAmount(record.budget_micro_inr)) throw bad("does not say what was approved");
      return;
    case "reserve": {
      const size = record.call === "hear" ? record.seconds : record.call === "decide" ? record.body_bytes : -1;
      if (!(size > 0) || !Number.isFinite(size) || !isAmount(record.micro_inr)) throw bad("is not a valid reservation");
      return;
    }
    case "settle": {
      const target = earlier[record.reservation - 1];
      if (target?.type !== "reserve" || target.call !== "decide" || settled.has(record.reservation)) throw bad("settles nothing");
      if (!isAmount(record.input_tokens) || !isAmount(record.micro_inr)) throw bad("has bad amounts");
      settled.add(record.reservation);
      return;
    }
    default:
      throw bad("is of an unknown type");
  }
}
// The marker says that live play was opened here once, so a missing ledger is a lost one.
const RULES: ChainRules<PlayRecord> = { check, receiptName: /^opened\.json$/ };

export const playPaths = (root: string) => {
  const folder = join(root, "receipts", "play");
  return { folder, ledger: join(folder, "play-ledger.jsonl"), marker: join(folder, "opened.json"), lock: join(folder, "ledger.lock") };
};

export type PlaySpent = { attempts: number; microInr: number; overruns: number; lastMinute: number };
export function summarisePlay(path: string, now: number): PlaySpent {
  const amounts = new Map<number, number>();
  const spent: PlaySpent = { attempts: 0, microInr: 0, overruns: 0, lastMinute: 0 };
  for (const record of readChain(path, RULES).records) {
    if (record.type === "reserve") {
      spent.attempts++;
      if (now - Date.parse(record.at) < 60_000) spent.lastMinute++; // a clock set back counts as recent
      amounts.set(record.seq, record.micro_inr);
    } else if (record.type === "settle") {
      if (record.micro_inr > amounts.get(record.reservation)!) spent.overruns++;
      amounts.set(record.reservation, record.micro_inr);
    }
  }
  spent.microInr = [...amounts.values()].reduce((a, b) => a + b, 0);
  return spent;
}

// Why one more attempt of this size may not be sent, or null. After an overrun the
// estimates can't be trusted, so play stays closed until the owner has looked.
function refusal(spent: PlaySpent, amount: number, limits: SpeechLimits): Error | null {
  if (spent.attempts + 1 > limits.attempts) return new LimitReached("attempts_in_total");
  if (spent.overruns > 0 || spent.microInr + amount > limits.budgetMicroInr) return new LimitReached("local_budget");
  return spent.lastMinute + 1 > PLAY_ATTEMPTS_PER_MINUTE ? new TooBusy() : null;
}

const LOCK_TRIES = 200;
const LOCK_WAIT_MS = 10;
export type BudgetOptions = { root: string; limits: SpeechLimits; now: () => number; sleep: (ms: number) => Promise<void> };

export function fileBudget({ root, limits, now, sleep }: BudgetOptions): Budget & { open: (opening: Omit<Opening, "attempts_allowed" | "budget_micro_inr">) => Promise<PlaySpent> } {
  const { folder, ledger, marker, lock } = playPaths(root);

  // Reading, deciding and writing happen in one go, with every other process kept out.
  async function alone<T>(work: () => T): Promise<T> {
    for (let tries = 1; ; tries++) {
      const release = takeLock(lock, now());
      if (release !== null) {
        try {
          return work();
        } finally {
          release();
        }
      }
      if (tries >= LOCK_TRIES) throw new BudgetUnavailable();
      await sleep(LOCK_WAIT_MS);
    }
  }

  return {
    open: (opening) =>
      alone(() => {
        const at = now();
        const spent = summarisePlay(ledger, at);
        const event = { type: "open", attempts_allowed: limits.attempts, budget_micro_inr: limits.budgetMicroInr, ...opening } as const;
        appendChain<PlayRecord>(ledger, event, at, RULES);
        mkdirSync(folder, { recursive: true });
        if (!existsSync(marker)) writeFileSync(marker, `${JSON.stringify({ opened_at: timeInIst(at), note: "Live play was opened here. Without play-ledger.jsonl beside this file, it stays closed." })}\n`);
        return spent;
      }),
    reserve: (call) =>
      alone(() => {
        const at = now();
        const micro_inr = speechAmount(call);
        const refused = refusal(summarisePlay(ledger, at), micro_inr, limits);
        if (refused !== null) throw refused;
        return appendChain<PlayRecord>(ledger, { type: "reserve", ...call, micro_inr }, at, RULES);
      }),
    settle: (reservation, inputTokens) =>
      alone(() => {
        appendChain<PlayRecord>(ledger, { type: "settle", reservation, input_tokens: inputTokens, micro_inr: costMicroInr(inputTokens) }, now(), RULES);
      }),
    isOpen: async () => {
      try {
        const refused = await alone(() => refusal(summarisePlay(ledger, now()), reservationMicroInr(MAX_BODY_BYTES), limits));
        return refused === null || refused instanceof TooBusy;
      } catch {
        return false;
      }
    },
  };
}
