// Compares the first live trial with the spending record. Sends nothing.
// Run: node evidence/live-trial-1/check.ts
import { readFileSync } from "node:fs";
import { parseDeck } from "../../src/core/deck.ts";
import { percent } from "../../src/core/doll.ts";
import { buildBeliefRequest, toCandidates } from "../../src/sarvam/prism.ts";
import { THRESHOLD } from "../../src/settings.ts";
import { playPaths, summarisePlay } from "../../src/web/budget.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const deck = parseDeck(JSON.parse(read("src/decks/cs-ml.json")));
const trial = JSON.parse(read("evidence/live-trial-1/trial.json"));
const { ledger } = playPaths(process.cwd());
const spent = summarisePlay(ledger, Date.now()); // throws if the chain is broken
const events = readFileSync(ledger, "utf8").trim().split("\n").map((line) => JSON.parse(line));
const reserved = events.filter((event) => event.type === "reserve");
let [n, tokens, micro, problems] = [0, 0, 0, 0];
const expect = (isTrue: boolean, what: string) => { if (!isTrue) { problems++; console.log(`WRONG: ${what}`); } };

for (const round of trial.rounds) {
  const lines: string[] = [];
  for (const { line, page, browser_ms, reply } of round.lines) {
    lines.push(line);
    const attempt = reserved[n++];
    const outcome = events.find((event) => event.reservation === attempt.seq);
    const [top, p] = Object.entries(reply as Record<string, number>).sort((a, b) => b[1] - a[1])[0]!;
    expect(attempt.body_bytes === Buffer.byteLength(buildBeliefRequest(lines, toCandidates(deck))), `request ${n} held more or less than the lines`);
    expect(outcome?.type === "settle" && outcome.micro_inr === outcome.input_tokens * 5, `request ${n} is not settled`);
    expect(page === `${deck.find((card) => card.id === top)?.name_en} ${percent(p)}`, `request ${n} was shown differently`);
    tokens += outcome.input_tokens;
    micro += outcome.micro_inr;
    console.log([n, round.language, `${top} ${p.toFixed(4)}`, p >= THRESHOLD ? "named" : "unsure", top === round.card ? "right" : "WRONG CARD", `server ${Date.parse(outcome.at) - Date.parse(attempt.at)} ms`, `browser ${browser_ms} ms`, `${outcome.input_tokens} tokens`, `₹${outcome.micro_inr / 1e6}`].join(" | "));
  }
}
expect(reserved.length === n && spent.waiting.length === 0, "the record has other or open requests");
console.log(`${n} requests, ${tokens} tokens, ₹${micro / 1e6}. Problems: ${problems}`);
