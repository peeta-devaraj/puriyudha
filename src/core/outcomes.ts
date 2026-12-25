// Sorts one result into exactly one group. `null` means the request ended in an
// error, which is never the same thing as an abstention.
import { NOT_ENOUGH_ID } from "../settings.ts";
import { isLocked, topOption } from "./belief.ts";
import type { Probabilities } from "./types.ts";

export const TARGET_OUTCOMES = [
  "right_locked",
  "right_unlocked",
  "wrong_locked",
  "wrong_unlocked",
  "abstained",
  "error",
] as const;
export type TargetOutcome = (typeof TARGET_OUTCOMES)[number];

export const VAGUE_OUTCOMES = ["false_lock", "no_lock", "error"] as const;
export type VagueOutcome = (typeof VAGUE_OUTCOMES)[number];

export function outcomeWithTarget(p: Probabilities | null, target: string, threshold: number): TargetOutcome {
  if (p === null) return "error";
  const top = topOption(p);
  if (top.id === NOT_ENOUGH_ID) return "abstained";
  const right = top.id === target && !top.tied;
  if (isLocked(p, threshold)) return right ? "right_locked" : "wrong_locked";
  return right ? "right_unlocked" : "wrong_unlocked";
}

export function outcomeWithoutTarget(p: Probabilities | null, threshold: number): VagueOutcome {
  if (p === null) return "error";
  return isLocked(p, threshold) ? "false_lock" : "no_lock";
}
