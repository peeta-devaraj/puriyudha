// Looks at the public game as any visitor could, and compares it with this folder:
//   node scripts/check-online.ts https://puriyudha.<account>.workers.dev          live play has to be closed
//   node scripts/check-online.ts https://puriyudha.<account>.workers.dev --open   it has to be open
// Check out the approved commit first. It asks for no guess unless live play is closed,
// and then only to see that the server refuses. So it can't cost anything.
import { resolve } from "node:path";
import { headersFor } from "../src/web/answers.ts";
import { onlineFiles } from "./build-online.ts";

export type Seen = { check: string; passed: boolean; saw: string };

export async function checkSite(address: string, files: Map<string, string | Buffer>, fetchImpl: typeof fetch, expected: "closed" | "open" = "closed"): Promise<Seen[]> {
  const site = new URL(address).origin;
  const results: Seen[] = [];
  const note = (check: string, passed: boolean, saw: unknown = "") => void results.push({ check, passed, saw: String(saw) });
  const get = (path: string, how: RequestInit = {}) => fetchImpl(`${site}${path}`, { redirect: "manual", signal: AbortSignal.timeout(15_000), ...how });

  const { "cache-control": _, ...headers } = headersFor(false);
  const served = [...files.keys()].filter((path) => path !== "_headers");
  const pages = await Promise.all(served.map(async (path) => {
    const response = await get(path === "index.html" ? "/" : `/${path}`);
    return { path, response, same: response.status === 200 && Buffer.from(await response.arrayBuffer()).equals(Buffer.from(files.get(path)!)) };
  }));
  note(`all ${served.length} files are the approved ones`, pages.every((page) => page.same), pages.filter((page) => !page.same).map((page) => `${page.path} (${page.response.status})`));
  const bare = pages.filter(({ response }) => Object.entries(headers).some(([name, value]) => response.headers.get(name) !== value));
  note("every file has the protective headers", bare.length === 0, bare.map((page) => page.path));
  const scripts = pages.filter(({ path, response }) => path.endsWith(".js") && !/javascript/.test(response.headers.get("content-type") ?? ""));
  note("scripts are served as JavaScript", scripts.length === 0, scripts.map((page) => page.path));

  const hidden = ["/_headers", "/wrangler.jsonc", "/src/online/worker.ts", "/receipts/ledger.jsonl", "/.git/config", "/.env"];
  const open = await Promise.all(hidden.map(async (path) => [path, (await get(path)).status] as const));
  note("nothing else is served", open.every(([, status]) => status === 404), open.filter(([, status]) => status !== 404).join(" "));

  const status = await get("/api/open");
  const says = await status.text();
  const isClosed = status.status === 200 && says === '{"open":false}';
  const isOpen = status.status === 200 && says === '{"open":true}';
  note(`live play is ${expected}`, expected === "open" ? isOpen : isClosed, `${status.status} ${says.slice(0, 80)}`);
  if (isClosed) {
    const refused = await get("/api/believe", { method: "POST", headers: { origin: site, "content-type": "application/json" }, body: JSON.stringify({ lines: ["one"] }) });
    const why = await refused.text();
    note("a line is refused", refused.status === 503 && why === '{"error":"closed"}', `${refused.status} ${why.slice(0, 80)}`);
  }
  return results;
}

if (import.meta.main) {
  const address = process.argv[2];
  if (!/^https:\/\/[\w.-]+\/?$/.test(address ?? "")) {
    console.error("Give the public address, such as https://puriyudha.example.workers.dev");
    process.exit(2);
  }
  const results = await checkSite(address, onlineFiles(resolve(import.meta.dirname, "..")), fetch, process.argv[3] === "--open" ? "open" : "closed");
  for (const { check, passed, saw } of results) console.log(`${passed ? "ok  " : "FAIL"} ${check}${passed ? "" : `  saw: ${saw}`}`);
  process.exitCode = results.every((result) => result.passed) ? 0 : 1;
}
