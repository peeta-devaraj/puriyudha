# Work Order 3R: evidence

25 December 2026. Code tested: commit `5959985`, from a fresh clone. **No request went to Sarvam, no key was read, and nothing was installed, deployed or pushed.** Live play has never been run.

| Check | Result |
|---|---|
| All tests | **696 of 696 passed** |
| Installed Chrome | **151 of 151 checks passed** |
| Of the 145 earlier Chrome checks | All still there and passing |
| Bugs planted in the changed files | 68 planted, 68 caught. The first pass caught 60 of 65, and the tests were sharpened |
| Run 1's 47 request bodies, receipts, deck, 0.80 threshold, fixtures, rubric | Unchanged |

## The fault

Reproduced on `912c725` with the real file ledger, before any change. A valid pretend reply reported 67,891 tokens while the ledger was locked:

| | Before | Now |
|---|---|---|
| That request | 200 | **503, closed** |
| The next one, with the lock gone | **200, sent** | 503, closed, nothing sent |
| A new start | Allowed | **Refused** |
| On record | The amount set aside, nothing about the real cost | The same amount, and the real cost in `stopped.json` |

**Cause:** the server only printed a message when a cost couldn't be written. The record could not show it either, because an ordinary failed request looked the same: set aside, and nothing after it.

## The fix

1. **Every request gets one outcome on record:** what it used, or "kept" with a reason. A request without an outcome therefore means a lost cost.
2. **If the outcome can't be written, live play closes at once,** and that answer isn't shown. A separate file, `stopped.json`, closes every other server in the folder too. It doesn't need the lock.
3. **A start refuses** if that file exists or any request has no outcome. Deleting `stopped.json` alone changes nothing.

| Tested | Result |
|---|---|
| Cost can't be written: valid reply, malformed reply and failed reply that ran far over, and four more kinds | Closed for good, full amount kept, start refused, also five hours later |
| Ordinary trouble: error, malformed reply, no connection, no reply in time | "Kept" on record, play goes on, a new start works |
| First try fails and its outcome can't be written | No second try |
| Two servers, and a separate program | All closed as soon as one loses track |
| Two questions at once, one loses track | The other, already sent, is recorded. Nothing more is sent |
| Server dies with a request open | Next start refused |
| Older copy of the record put back while she is thinking | Closed for good |
| Changed records | 11 kinds, each refused for its own reason |

## The first live trial

- **`APPROVED_PLAY_ATTEMPTS` is now required,** beside the rupees. Without it, live play doesn't start.
- Tested with 10 and ₹0.25 through the start command: exactly 10 requests left, one retry and one restart included.
- Ten of the largest possible lines, all failed, still fit into ₹0.25.
- **Typed only.** `--microphone` is gone from the start command, so no option can send speech.

## What the record cannot do

Whole requests removed from the end together with their outcomes, or an older copy put back between two starts, are **not noticed**. A test shows this, named "KNOWN LIMIT", so that nobody claims more later. `docs/PLAY.md`, `README.md` and `src/runner/chain.ts` now say so, and the Work Order 3 report is marked as corrected.

## Screenshots

`mocked-live-cost-not-recorded.png` shows what a player sees. **The LIVE banner there and in `mocked-live-budget-used-up.png` is a mock-up run with a pretend Sarvam.** The other two show that normal play is unchanged. The full set is in `evidence/work-order-3/`.
