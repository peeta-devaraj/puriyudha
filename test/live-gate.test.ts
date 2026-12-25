// Live mode must refuse unless every condition holds. Each test starts from a
// project where a live run would be allowed, breaks one thing, and counts fetches.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { approvedBudget } from "../src/runner/gate.ts";
import { card, deck, failure, fakeProject, lastReceipt, ok, perfect, reply, RUN_1, RUN_2, start } from "./helpers.ts";
import type { Project } from "./helpers.ts";

test("with every condition met, the (fake) run goes ahead", async () => {
  const { calls, exitCode } = await start(fakeProject(), RUN_1);
  assert.equal(calls.length, 47);
  assert.equal(exitCode, 0);
});

const approvedDeck = () => deck.map((c) => ({ ...c, description_approved: true }));
const editEntry = (label: string, change: (lines: string[]) => string[]) => (p: Project) => {
  const [kind, id] = label.split(":");
  const entry = p.entries.find((e) => e.kind === kind && (kind === "vague" || e.card_id === id))!;
  entry.lines = change(entry.lines);
  p.writeEntries(p.entries);
};

const BREAK_ONE: [string, (p: Project) => void, string[]?][] = [
  ["no run number", () => {}, ["--live"]],
  ["run 0", () => {}, ["--live", "--run", "0"]],
  ["run 3", () => {}, ["--live", "--run", "3"]],
  ["run 1.0", () => {}, ["--live", "--run", "1.0"]],
  ["an unknown option", () => {}, [...RUN_1, "--force"]],
  ["a stray word", () => {}, [...RUN_1, "now"]],
  ["run 2 before run 1", () => {}, RUN_2],
  ["no key", (p) => delete p.env.SARVAM_API_KEY],
  ["an empty key", (p) => (p.env.SARVAM_API_KEY = "")],
  ["a key of spaces", (p) => (p.env.SARVAM_API_KEY = "   ")],
  ["a key with a line break", (p) => (p.env.SARVAM_API_KEY = "abc\ndef")],
  ["no budget", (p) => delete p.env.APPROVED_BUDGET_INR],
  ["a budget of 0", (p) => (p.env.APPROVED_BUDGET_INR = "0")],
  ["a budget over 10", (p) => (p.env.APPROVED_BUDGET_INR = "10.01")],
  ["a negative budget", (p) => (p.env.APPROVED_BUDGET_INR = "-5")],
  ["a budget in words", (p) => (p.env.APPROVED_BUDGET_INR = "ten")],
  ["one description not approved", (p) => p.writeDeck(approvedDeck().map((c) => (c.id === "loop" ? { ...c, description_approved: false } : c)))],
  ["approval written as text", (p) => p.writeDeck(approvedDeck().map((c) => (c.id === "loop" ? { ...c, description_approved: "true" as unknown as boolean } : c)))],
  ["no deck file", (p) => rmSync(join(p.root, "src", "decks", "cs-ml.json"))],
  ["a deck with 11 cards", (p) => p.writeDeck(approvedDeck().slice(1))],
  ["no synthetic file", (p) => rmSync(join(p.root, "fixtures", "synthetic.json"))],
  ["no explanations file", (p) => rmSync(join(p.root, "fixtures", "owner-explanations.json"))],
  ["an explanations file that is not JSON", (p) => writeFileSync(join(p.root, "fixtures", "owner-explanations.json"), "{")],
  ["21 entries", (p) => p.writeEntries(p.entries.slice(1))],
  ["only 3 vague entries", (p) => p.writeEntries(p.entries.slice(0, -1))],
  ["a repeated entry", (p) => p.writeEntries([p.entries[1], ...p.entries.slice(1)])],
  ["a pair in the wrong language", (p) => ((p.entries.find((e) => e.kind === "pair")!.language = "ta-en"), p.writeEntries(p.entries))],
  ["a vague entry tied to a card", (p) => ((p.entries.at(-1)!.card_id = "stack"), p.writeEntries(p.entries))],
  ["one entry still a placeholder", editEntry("clear:stack", () => ["OWNER TO WRITE"])],
  ["a placeholder among real lines", editEntry("vague:", (l) => [...l, "owner to write"])],
  ["an entry with 2 lines", editEntry("pair:queue", (l) => l.slice(0, 2))],
  ["an entry with 6 lines", editEntry("pair:queue", (l) => [...l, ...l])],
  ["an entry with a blank line", editEntry("pair:queue", (l) => [...l, " "])],
  ["a line over 200 characters", editEntry("pair:queue", (l) => [...l, "x".repeat(201)])],
  ["a clear entry that says its own name", editEntry("clear:stack", (l) => [...l, "so it is a stack"])],
  ["a pair entry that says a spelling of its name", editEntry("pair:recursion", (l) => [...l, "very recursive"])],
  ["a ta-en entry that says its name in Tamil", editEntry("clear:queue", (l) => [...l, `அது ${card("queue").name_ta} தான்`])],
  ["another run in progress", (p) => (mkdirSync(join(p.root, "receipts"), { recursive: true }), writeFileSync(join(p.root, "receipts", "run.lock"), "{}"))],
  ["a damaged ledger", (p) => (mkdirSync(join(p.root, "receipts"), { recursive: true }), writeFileSync(p.ledger, "oops\n"))],
  ["a lost ledger", (p) => (mkdirSync(join(p.root, "receipts"), { recursive: true }), writeFileSync(join(p.root, "receipts", "run-1-1.json"), "{}"))],
];

for (const [why, breakIt, argv = RUN_1] of BREAK_ONE) {
  test(`nothing is sent with ${why}`, async () => {
    const project = fakeProject();
    breakIt(project);
    const receiptsBefore = project.receipts().length;
    const ledgerBefore = existsSync(project.ledger) ? readFileSync(project.ledger, "utf8") : null;
    const { calls, exitCode } = await start(project, argv);
    assert.equal(calls.length, 0);
    assert.notEqual(exitCode, 0);
    assert.equal(project.receipts().length, receiptsBefore);
    assert.equal(existsSync(project.ledger) ? readFileSync(project.ledger, "utf8") : null, ledgerBefore);
  });
}

test("the budget must be a plain amount above 0 and up to 10", () => {
  for (const [text, value] of [["10", 10], ["0.5", 0.5], ["10.00", 10]] as const) assert.equal(approvedBudget(text), value);
  for (const text of [undefined, "", " ", "0", "0.0", "-1", "10.0001", "11", "1e1", "0x5", "Infinity", "NaN", "5 ", "₹5", "5,0"]) {
    assert.equal(approvedBudget(text), null, String(text));
  }
});

test("a refusal gives every reason at once and never prints the key", async () => {
  const project = fakeProject();
  project.env = { SARVAM_API_KEY: "bad key here", APPROVED_BUDGET_INR: "99" };
  project.writeDeck(deck.map((c) => ({ ...c, description_approved: false })));
  await start(project, RUN_1);
  const printed = project.output.join("\n");
  assert.match(printed, /LIVE MODE REFUSED/);
  for (const expected of [/SARVAM_API_KEY/, /APPROVED_BUDGET_INR/, /not approved/]) assert.match(printed, expected);
  assert.ok(!printed.includes("bad key here"));
});

test("two runners started together: one runs, the other is refused", async () => {
  const project = fakeProject();
  const slow = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    return ok(reply("stack", 0.5));
  };
  const both = await Promise.all([start(project, RUN_1, slow), start(project, RUN_1, slow)]);
  assert.deepEqual(both.map((r) => r.calls.length).sort((a, b) => a - b), [0, 47]);
  assert.match(project.output.join("\n"), /Another run is in progress/);
  assert.equal(project.receipts().length, 1);
});

test("the lock is released after a run and after a refusal", async () => {
  const project = fakeProject();
  const lock = join(project.root, "receipts", "run.lock");
  await start(project, RUN_2); // refused by the ledger check, after the lock is taken
  assert.equal(existsSync(lock), false);
  await start(project, RUN_1);
  assert.equal(existsSync(lock), false);
});

// ---- Run 2 ----

const reworded = (p: Project) =>
  p.writeDeck(approvedDeck().map((c) => (c.id === "loop" ? { ...c, listener_description: `${c.listener_description} at last` } : c)));

test("after a complete run 1, run 2 needs a change note and changed settings", async () => {
  const project = fakeProject();
  assert.equal((await start(project, RUN_1)).calls.length, 47);
  assert.equal((await start(project, RUN_1)).calls.length, 0, "run 1 cannot be repeated");
  assert.equal((await start(project, RUN_2)).calls.length, 0, "unchanged settings");
  reworded(project);
  assert.equal((await start(project, ["--live", "--run", "2"])).calls.length, 0, "no note");
  assert.equal((await start(project, ["--live", "--run", "2", "--change-note", "  "])).calls.length, 0, "blank note");
  assert.equal((await start(project, RUN_2)).calls.length, 47);
  assert.equal(lastReceipt(project).change_note, "reworded two descriptions");
  assert.equal((await start(project, RUN_2)).calls.length, 0, "there is no third run");
});

test("approving a card or editing its private fields does not count as changed settings", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  project.writeDeck(approvedDeck().map((c) => ({ ...c, key_points_approved: true, forbidden: ["one", "two", "three"] })));
  assert.equal((await start(project, RUN_2)).calls.length, 0);
});

test("after an incomplete run 1, run 2 may keep the settings but still needs a note", async () => {
  const project = fakeProject();
  const dies: typeof perfect = (seen) => (seen.number === 10 ? failure(402) : perfect(seen));
  assert.equal((await start(project, RUN_1, dies)).calls.length, 10);
  assert.equal((await start(project, ["--live", "--run", "2"])).calls.length, 0);
  assert.equal((await start(project, RUN_2)).calls.length, 47);
});

test("a change note that repeats the key or an explanation is refused", async () => {
  const project = fakeProject();
  await start(project, RUN_1);
  reworded(project);
  for (const note of [`used ${project.env.SARVAM_API_KEY}`, `cut "${project.entries[3].lines[1]}"`]) {
    assert.equal((await start(project, ["--live", "--run", "2", "--change-note", note])).calls.length, 0);
  }
});
