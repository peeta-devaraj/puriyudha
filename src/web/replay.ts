// The recorded round: three lines saved in a small file, and Prism's own numbers read
// from the untouched run 1 receipt. Nothing here is live, and the page says so throughout.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseBeliefResponse } from "../sarvam/prism.ts";
import type { Candidate, Provenance } from "../core/types.ts";
import type { Probabilities } from "../core/types.ts";

export type SavedAnswer = { line: string; probabilities: Probabilities };
export type Replay = {
  card_id: string;
  recorded_at: string;
  commit: string;
  model: string;
  provenance: Provenance;
  steps: SavedAnswer[];
  other: SavedAnswer & { asked_at: string }; // the wrong choice after the first line, asked on another day
};

const top = (reading: Probabilities) => Object.keys(reading).reduce((a, b) => (reading[b] > reading[a] ? b : a));

export function loadReplay(root: string, candidates: readonly Candidate[]): Replay {
  const read = (...path: string[]) => JSON.parse(readFileSync(join(root, ...path), "utf8"));
  const saved = read("fixtures", "recorded-round.json") as { card_id: string; receipt: string; request_numbers: number[]; provenance: Provenance; lines: string[] };
  const receipt = read("receipts", saved.receipt);
  if (receipt.source !== "live" || receipt.status !== "complete") throw new Error("The recorded round needs a complete live receipt");
  if (saved.lines.length !== saved.request_numbers.length) throw new Error("The recorded round has a line without a result");
  const other = read("fixtures", "other-line.json") as SavedAnswer & { source: string; asked_at: string };
  if (other.source !== "live") throw new Error("The wrong choice needs a real answer");
  if (saved.lines.includes(other.line)) throw new Error("The wrong choice is in the recorded round already");
  const ids = candidates.map((c) => c.id);
  // Held to the same rules as a fresh reply.
  const checked = (choice: string, probabilities: unknown, input_tokens: number) =>
    parseBeliefResponse({ answers: { concept: { type: "choice", choice, confidence: null, probabilities } }, usage: { input_tokens } }, ids).probabilities;
  return {
    card_id: saved.card_id,
    recorded_at: receipt.run_at_ist,
    commit: receipt.commit,
    model: receipt.model_id,
    provenance: saved.provenance,
    steps: saved.lines.map((line, i) => {
      const request = receipt.requests.find((r: { number: number }) => r.number === saved.request_numbers[i]);
      if (request?.entry !== `clear:${saved.card_id}`) throw new Error("The recorded round points at another request");
      return { line, probabilities: checked(request.top, request.probabilities, request.input_tokens) };
    }),
    other: { line: other.line, probabilities: checked(top(other.probabilities), other.probabilities, 0), asked_at: other.asked_at },
  };
}
