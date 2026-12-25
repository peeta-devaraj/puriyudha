// Reads the explanations file: who wrote it, what is in it, and a hash that shows
// later whether two runs used the same examples.
import { createHash } from "node:crypto";
import { PROVENANCE_NOTES } from "../config.ts";
import type { Entry, Provenance } from "../core/types.ts";
import { readEntries } from "./plan.ts";

// `provenance` is null when the file does not declare one of the allowed values.
export type Input = { provenance: Provenance | null; entries: Entry[] };

// Exact spelling only. A near miss is not a declaration.
export const isProvenance = (value: unknown): value is Provenance =>
  typeof value === "string" && Object.hasOwn(PROVENANCE_NOTES, value);

export function readInput(raw: unknown): Input {
  const entries = readEntries(raw);
  const { provenance } = raw as { provenance?: unknown };
  return { provenance: isProvenance(provenance) ? provenance : null, entries };
}

// One hash for the whole set, covering everything that is sent or scored: the
// lines exactly as written, and the slot each belongs to. File layout, entry order,
// `group` labels and provenance are left out, so relabelling the same text cannot
// make it look like a new set. No hash of a single line is ever kept.
export function inputSha256(entries: readonly Entry[]): string {
  const rows = entries.map((e) => JSON.stringify([e.kind, e.card_id, e.language, e.lines])).sort();
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}
