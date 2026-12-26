// Writes the files the host serves for the online game into dist/online:
//   node scripts/build-online.ts
// The same page as on this computer, as plain JavaScript. Nothing is sent anywhere.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, resolve } from "node:path";
import { parseDeck } from "../src/core/deck.ts";
import { toCandidates } from "../src/sarvam/prism.ts";
import { headersFor } from "../src/web/answers.ts";
import { CLIENT_FILES } from "../src/web/handler.ts";
import { loadReplay } from "../src/web/replay.ts";
import { herVoice } from "../src/speech/her-voice.ts";
import { translations } from "../src/words/store.ts";

// A host picks the type of a file by its ending, and .ts often means a video.
const asJavaScript = (code: string) => stripTypeScriptTypes(code).replace(/(\bfrom\s*|\bimport\s*)"(\.{1,2}\/[^"]+)\.ts"/g, '$1"$2.js"');

export function onlineFiles(root: string): Map<string, string | Buffer> {
  const read = (path: string) => readFileSync(join(root, ...path.split("/")), "utf8");
  const deck = parseDeck(JSON.parse(read("src/decks/cs-ml.json")));
  const { "cache-control": _, ...headers } = headersFor(false); // the host lets a browser keep a file, but ask each time whether it changed
  const start = '<script type="module" src="/src/client/app.ts"></script>';
  const page = read("public/index.html");
  if (!page.includes(start)) throw new Error("The page starts another script than expected");
  const clips = herVoice(root, deck);
  const languages = translations(root, deck, CLIENT_FILES);
  return new Map<string, string | Buffer>([
    ["index.html", page.replace(start, start.replace(".ts", ".js"))],
    ["icon.svg", read("public/icon.svg")],
    ["style.css", read("public/style.css")],
    // "ask" means that the page asks the server whether a round can be played.
    ["game.json", JSON.stringify({ source: "live", microphone: false, open: "ask", deck, voice: [...clips.keys()], languages: [...languages.keys()], replay: loadReplay(root, toCandidates(deck)) })],
    ...[...clips].map(([clip, bytes]): [string, Buffer] => [`voice/${clip}.mp3`, bytes]),
    ...[...languages].map(([id, translation]): [string, string] => [`words/${id}.json`, JSON.stringify(translation)]),
    ...CLIENT_FILES.map((path): [string, string] => [path.replace(/\.ts$/, ".js"), asJavaScript(read(path))]),
    ["_headers", `/*\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`).join("")}`],
  ]);
}

export function buildOnline(root: string): string[] {
  const out = join(root, "dist", "online");
  const files = onlineFiles(root);
  rmSync(out, { recursive: true, force: true }); // only ever written by this script
  for (const [path, content] of files) {
    const target = join(out, ...path.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return [...files.keys()];
}

// One line for each file, so that what is online can be compared with what was approved.
export const inventory = (files: Map<string, string | Buffer>) =>
  [...files].map(([path, content]) => `${createHash("sha256").update(content).digest("hex")}  ${path}\n`).sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)).join("");

if (import.meta.main) {
  const root = resolve(import.meta.dirname, "..");
  const count = buildOnline(root).length;
  const list = inventory(onlineFiles(root));
  if (process.argv.includes("--list")) process.stdout.write(list);
  else console.log(`dist/online: ${count} files, inventory ${createHash("sha256").update(list).digest("hex").slice(0, 16)}`);
}
