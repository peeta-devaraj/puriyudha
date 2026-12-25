// Shared by every test. Importing this file blocks the network for the whole
// process, so a mistake shows up as a failed test and never as a real request.
import dns from "node:dns";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import { after } from "node:test";
import { main } from "../scripts/spike.ts";
import type { Dependencies } from "../scripts/spike.ts";
import { NOT_ENOUGH_ID } from "../src/config.ts";
import { parseDeck } from "../src/core/deck.ts";
import type { Card, Entry } from "../src/core/types.ts";
import { toCandidates } from "../src/sarvam/prism.ts";

const blocked = () => {
  throw new Error("A test tried to use the network");
};
globalThis.fetch = blocked as unknown as typeof fetch;
net.Socket.prototype.connect = blocked as unknown as typeof net.Socket.prototype.connect;
dns.lookup = blocked as unknown as typeof dns.lookup;

export const PROJECT = resolve(import.meta.dirname, "..");
export const KEY = "test-key-7f3a9c-not-real";

export const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
export const deck: Card[] = parseDeck(readJson(join(PROJECT, "src", "decks", "cs-ml.json")));
export const candidates = toCandidates(deck);
export const optionIds = candidates.map((c) => c.id);
export const card = (id: string): Card => deck.find((c) => c.id === id)!;
const synthetic = readJson(join(PROJECT, "fixtures", "synthetic.json"));
export const smokeLines: string[] = synthetic.smoke_lines;

// ---- Made-up explanations: gibberish, different for every entry ----

export function fakeEntries(): Entry[] {
  const { entries } = readJson(join(PROJECT, "fixtures", "owner-explanations.template.json"));
  return entries.map((entry: Entry, i: number) => ({
    ...entry,
    lines: synthetic.filler_lines.map((line: string) => `${line} wvq${i}`),
  }));
}

// ---- Replies ----

// A valid reply with `probability` on `id` and the rest shared out evenly.
export function reply(id: string, probability: number, extra: { tokens?: number; confidence?: number } = {}) {
  const rest = (1 - probability) / (optionIds.length - 1);
  return {
    answers: {
      concept: {
        type: "choice",
        choice: probability >= rest ? id : optionIds.find((other) => other !== id),
        confidence: extra.confidence ?? 0.5,
        probabilities: Object.fromEntries(optionIds.map((other) => [other, other === id ? probability : rest])),
      },
    },
    usage: { input_tokens: extra.tokens ?? 600 },
  };
}

export const respond = (status: number, json: unknown, headers: Record<string, string> = {}) =>
  new Response(typeof json === "string" ? json : JSON.stringify(json), { status, headers });
export const ok = (json: unknown) => respond(200, json, { "x-request-id": "req-0001" });
export const failure = (status: number, code = "some_error", headers: Record<string, string> = {}) =>
  respond(status, { error: { code, message: "made up", request_id: "req-9999" } }, headers);

// ---- A pretend clock, so nothing really waits ----

export function fakeClock() {
  let time = 1_000;
  const sleeps: number[] = [];
  return {
    clock: () => time,
    advance: (ms: number) => void (time += ms),
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
    sleeps,
  };
}

// ---- A pretend Sarvam ----

export type Call = { url: string; init: RequestInit; body: string; heard: string[]; startedAt: number };
export type Seen = { number: number; heard: string[]; entry: Entry | null; stage: number };
export type Behaviour = (seen: Seen) => Response | Promise<Response>;

// Right concept at 0.9 for clear and pair, "not enough yet" at 0.9 for vague and smoke.
export const perfect: Behaviour = ({ entry }) => ok(reply(entry?.card_id ?? NOT_ENOUGH_ID, 0.9));

export function fakePrism(entries: readonly Entry[], behave: Behaviour = perfect, time = fakeClock()) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const body = String(init.body);
    const heard: string[] = JSON.parse(body).state.heard_so_far;
    calls.push({ url: String(url), init, body, heard, startedAt: time.clock() });
    time.advance(100); // each reply takes 100 ms unless the test says otherwise
    const entry = entries.find((e) => e.lines.includes(heard[0])) ?? null;
    return behave({ number: calls.length, heard, entry, stage: heard.length });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl, time };
}

// ---- A throwaway project folder, inside this one ----

const TEMP = join(PROJECT, ".test-tmp");
const made: string[] = [];
after(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
  if (existsSync(TEMP) && readdirSync(TEMP).length === 0) rmSync(TEMP, { recursive: true, force: true });
});

export function tempFolder(): string {
  mkdirSync(TEMP, { recursive: true });
  const folder = mkdtempSync(join(TEMP, "t-"));
  made.push(folder);
  return folder;
}

export type Project = {
  root: string;
  entries: Entry[];
  env: Record<string, string | undefined>;
  output: string[];
  ledger: string;
  receipts: () => string[];
  writeDeck: (cards: readonly Card[]) => void;
  writeEntries: (entries: readonly Entry[], provenance?: unknown) => void;
};

// Everything a live run needs, all made up: approved cards, 22 entries, key and budget.
export function fakeProject(): Project {
  const root = tempFolder();
  cpSync(join(PROJECT, "fixtures", "synthetic.json"), join(root, "fixtures", "synthetic.json"), { recursive: true });
  cpSync(
    join(PROJECT, "fixtures", "owner-explanations.template.json"),
    join(root, "fixtures", "owner-explanations.template.json"),
  );
  mkdirSync(join(root, "src", "decks"), { recursive: true });
  const entries = fakeEntries();
  const receiptsFolder = join(root, "receipts");
  const project: Project = {
    root,
    entries,
    env: { SARVAM_API_KEY: KEY, APPROVED_BUDGET_INR: "10" },
    output: [],
    ledger: join(receiptsFolder, "ledger.jsonl"),
    receipts: () =>
      existsSync(receiptsFolder) ? readdirSync(receiptsFolder).filter((f) => f.startsWith("run-") && f.endsWith(".json")).sort().map((f) => join(receiptsFolder, f)) : [],
    writeDeck: (cards) => writeFileSync(join(root, "src", "decks", "cs-ml.json"), JSON.stringify(cards)),
    writeEntries: (list, provenance = "ai-assisted-development") =>
      writeFileSync(join(root, "fixtures", "owner-explanations.json"), JSON.stringify({ provenance, entries: list })),
  };
  project.writeDeck(deck.map((c) => ({ ...c, description_approved: true })));
  project.writeEntries(entries);
  return project;
}

let wallClock = Date.parse("2026-12-25T04:00:00Z");

export function dependencies(project: Project, prism: ReturnType<typeof fakePrism>, extra: Partial<Dependencies> = {}): Dependencies {
  return {
    root: project.root,
    env: project.env,
    fetchImpl: prism.fetchImpl,
    source: "fake",
    print: (line) => void project.output.push(line),
    sleep: prism.time.sleep,
    random: () => 0.5,
    clock: prism.time.clock,
    now: () => (wallClock += 1),
    ...extra,
  };
}

export const RUN_1 = ["--live", "--run", "1"];
export const RUN_2 = ["--live", "--run", "2", "--change-note", "reworded two descriptions"];

export async function start(project: Project, argv: string[], behave: Behaviour = perfect, extra: Partial<Dependencies> = {}) {
  const prism = fakePrism(project.entries, behave);
  const exitCode = await main(argv, dependencies(project, prism, extra));
  return { exitCode, calls: prism.calls, time: prism.time };
}

export const lastReceipt = (project: Project) => readJson(project.receipts().at(-1)!);

// Waits for something that happens in a moment, and fails if it doesn't.
export async function until(isTrue: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !isTrue(); i++) await new Promise((done) => setTimeout(done, 5));
  if (!isTrue()) throw new Error("It never happened");
}
