// The settings plus their fingerprint. Browser code imports settings.ts directly,
// because a browser has no node:crypto.
import { createHash } from "node:crypto";
import type { Candidate } from "./core/types.ts";
import { INSTRUCTIONS, MODEL, THRESHOLD } from "./settings.ts";

export * from "./settings.ts";

// A short proof of which settings produced a result. Run 2 must differ from a complete run 1.
export function settingsFingerprint(candidates: readonly Candidate[], threshold = THRESHOLD): string {
  const settings = {
    model: MODEL,
    instructions: INSTRUCTIONS,
    candidates: candidates.map((c) => [c.id, c.listener_description]),
    threshold,
  };
  return createHash("sha256").update(JSON.stringify(settings)).digest("hex");
}
