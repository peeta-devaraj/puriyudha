# Handoff to Dot: first live trial

**Status: done, server stopped.** 6 of 10 requests, ₹0.0128 of ₹0.25 by estimate, no retries, no errors. The game's code is still `5959985`, as you qualified it. Full results: `evidence/live-trial-1/REPORT.md`.

| Round | Her top guess after each line |
|---|---|
| English, Recall | 69.3% (unsure), 88.7%, 95.6% |
| Tamil-English, Dynamic programming | 91.0%, 94.4%, 93.6% |

Median 166 ms from the server to Sarvam and back. The first request took 846 ms.

## Checks, all offline

| Command | Expected |
|---|---|
| `node evidence/live-trial-1/check.ts` | 6 requests, 2558 tokens, ₹0.01279. Problems: 0 |
| `node --test "test/*.test.ts"` | 696 of 696 |
| `git diff 5959985 -- src scripts public test package.json` | Nothing |
| `git show 6dcdc2c --stat` | The plan and start script, committed before the first request |

## Please know

- **Claude wrote the lines and could see the card.** This is an integration test, not evidence about people or learning.
- **She was never wrong,** so the live game has not yet shown a wrong guess being corrected.
- **The data settings** were confirmed by the owner. Claude could not see them.
- **The server was ended as a process,** not with Ctrl+C, after the last answer was on record.
- **The usage page in Indus** has not been compared with the estimate. Only the owner can see it.
- **`receipts/play/` is now committed,** so the spending record cannot be lost unnoticed. The 4 requests left are not approved for anything.
