// Started by money.test.ts as its own process. It dies during the fourth request.
import { main } from "../scripts/spike.ts";
import { NOT_ENOUGH_ID } from "../src/config.ts";

let sent = 0;
const fetchImpl = (async (_url: string, init: RequestInit) => {
  if (++sent === 4) process.exit(9);
  const ids = Object.keys(JSON.parse(String(init.body)).questions.concept.criteria);
  const probabilities = Object.fromEntries(ids.map((id) => [id, id === NOT_ENOUGH_ID ? 1 : 0]));
  const concept = { type: "choice", choice: NOT_ENOUGH_ID, probabilities };
  return new Response(JSON.stringify({ answers: { concept }, usage: { input_tokens: 600 } }));
}) as unknown as typeof fetch;

await main(["--live", "--run", "1"], {
  root: process.argv[2],
  env: { SARVAM_API_KEY: "test-key-child", APPROVED_BUDGET_INR: "10" },
  fetchImpl,
  source: "fake",
  print: () => {},
  sleep: async () => {},
});
