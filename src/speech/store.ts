// What came back, kept in a private folder that Git ignores. It holds transcripts, so
// nothing here may be copied into a receipt. A finished request is never sent twice.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Probabilities } from "../core/types.ts";
import type { HearMode } from "./saaras.ts";

export type Heard = { clip_sha256: string; mode: HearMode; transcript: string; latency_ms: number };
export type Decided = { body_sha256: string; probabilities: Probabilities; latency_ms: number };
export type Store = { heard: Heard[]; decided: Decided[] };

export const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

export function readStore(path: string): Store {
  if (!existsSync(path)) return { heard: [], decided: [] };
  const store = JSON.parse(readFileSync(path, "utf8")) as Store;
  if (!Array.isArray(store.heard) || !Array.isArray(store.decided)) throw new Error("The private results file is not usable");
  return store;
}

// Written beside the old file and then swapped, so a crash cannot leave half a file.
export function writeStore(path: string, store: Store): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.new`, `${JSON.stringify(store, null, 2)}\n`);
  renameSync(`${path}.new`, path);
}

export const findHeard = (store: Store, clipSha: string, mode: HearMode) =>
  store.heard.find((h) => h.clip_sha256 === clipSha && h.mode === mode) ?? null;
export const findDecided = (store: Store, body: string) => {
  const sha = sha256(body);
  return store.decided.find((d) => d.body_sha256 === sha) ?? null;
};
