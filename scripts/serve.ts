// Plays the typed round in a browser on this computer: node scripts/serve.ts
// It answers with an offline stand-in. It reads no key and sends nothing to Sarvam.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseDeck } from "../src/core/deck.ts";
import { createHandler } from "../src/web/handler.ts";
import { listen } from "../src/web/listen.ts";
import { standIn } from "../src/web/standin.ts";

const root = resolve(import.meta.dirname, "..");
const deck = parseDeck(JSON.parse(readFileSync(join(root, "src", "decks", "cs-ml.json"), "utf8")));

try {
  const { origin } = await listen(
    (at) => createHandler({ root, deck, origin: at, source: "test_data", transport: { fetchImpl: standIn, key: "offline-stand-in" } }),
    Number(process.env.PORT ?? 4180),
  );
  console.log(`Puriyudha? is ready: ${origin}`);
  console.log("TEST DATA: an offline stand-in is answering, not Sarvam. Press Ctrl+C to stop.");
} catch (error) {
  const taken = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
  console.error(taken ? "That port is in use. Set PORT to another number." : "The server could not start.");
  process.exitCode = 1;
}
