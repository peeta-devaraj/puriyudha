// Which version of the project made a receipt.
import { execFileSync } from "node:child_process";

export function currentCommit(root: string): { sha: string; uncommittedChanges: boolean | null } {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { sha: git("rev-parse", "HEAD"), uncommittedChanges: git("status", "--porcelain") !== "" };
  } catch {
    return { sha: "unknown", uncommittedChanges: null };
  }
}
