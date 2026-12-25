// Started by play.test.ts as its own process: tries to reserve more than there is.
import { fileBudget } from "../src/web/budget.ts";

const [root, attempts, tries] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
const budget = fileBudget({ root, limits: { attempts, budgetMicroInr: 10_000_000 }, now: Date.now, sleep: (ms) => new Promise((done) => setTimeout(done, ms)) });
let reserved = 0;
for (let i = 0; i < tries; i++) {
  try {
    await budget.reserve({ call: "decide", body_bytes: 2_000 });
    reserved++;
  } catch (error) {
    if ((error as { limit?: string }).limit !== "attempts_in_total") throw error;
  }
}
console.log(reserved);
