// An append-only file in which every line carries the hash of the line before it, so a
// line changed by accident, moved or lost from the middle is noticed. All the spending
// ledgers are built on it. It is no protection against somebody with access to the
// folder: whole lines removed from the end, an older copy put back, or a file written
// anew with fresh hashes all look intact.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, writeSync } from "node:fs";
import { dirname } from "node:path";

export class LedgerDamaged extends Error {
  constructor(problem: string) {
    super(`The ledger cannot be trusted: ${problem}`);
    this.name = "LedgerDamaged";
  }
}

export type Chained = { seq: number; at: string; prev: string };
export type ChainRules<R extends Chained> = {
  // Throws LedgerDamaged if the record does not fit the ones before it.
  check: (record: R, earlier: readonly R[], settled: Set<number>) => void;
  // If a file with such a name exists, a missing ledger was lost and is not new.
  receiptName: RegExp;
};

export function timeInIst(ms: number): string {
  return new Date(ms + 5.5 * 3_600_000).toISOString().replace("Z", "+05:30");
}

const FIRST_PREV = "0".repeat(64);
const hash = (line: string) => createHash("sha256").update(line).digest("hex");

export function readChain<R extends Chained>(path: string, rules: ChainRules<R>): { records: R[]; lastHash: string } {
  if (!existsSync(path)) {
    // A lost ledger must not hand back a fresh budget.
    const folder = dirname(path);
    if (existsSync(folder) && readdirSync(folder).some((name) => rules.receiptName.test(name))) {
      throw new LedgerDamaged("it is missing, but receipts from earlier runs exist");
    }
    return { records: [], lastHash: FIRST_PREV };
  }
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new LedgerDamaged("it cannot be read");
  }
  if (text === "") throw new LedgerDamaged("it is empty");
  if (!text.endsWith("\n")) throw new LedgerDamaged("the last line was cut off");

  const records: R[] = [];
  const settled = new Set<number>();
  let lastHash = FIRST_PREV;
  for (const line of text.slice(0, -1).split("\n")) {
    let record: R;
    try {
      record = JSON.parse(line);
    } catch {
      throw new LedgerDamaged(`line ${records.length + 1} is not JSON`);
    }
    if (record === null || typeof record !== "object") throw new LedgerDamaged(`line ${records.length + 1} is not a record`);
    if (record.seq !== records.length + 1 || record.prev !== lastHash) {
      throw new LedgerDamaged(`line ${records.length + 1} was changed, moved or follows a missing line`);
    }
    rules.check(record, records, settled);
    records.push(record);
    lastHash = hash(line);
  }
  return { records, lastHash };
}

export function appendChain<R extends Chained>(path: string, event: Omit<R, keyof Chained>, now: number, rules: ChainRules<R>): number {
  const { records, lastHash } = readChain(path, rules); // re-read every time: a damaged file stops the run
  const seq = records.length + 1;
  const line = JSON.stringify({ seq, at: timeInIst(now), ...event, prev: lastHash });
  mkdirSync(dirname(path), { recursive: true });
  const file = openSync(path, "a");
  try {
    writeSync(file, `${line}\n`);
    fsyncSync(file); // on disk before the request leaves
  } finally {
    closeSync(file);
  }
  return seq;
}
