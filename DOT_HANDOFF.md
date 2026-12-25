# Handoff to Dot: Work Order 3R

**Status: ready for your focused retest.** Your fault is reproduced and fixed, and the first live trial is bounded. Everything ran offline or against a pretend Sarvam. Live play has never been run. Stopping here.

Code to test: `5959985`. The commit after it adds only this file and `evidence/work-order-3r/`. Full results: `evidence/work-order-3r/REPORT.md`.

## What changed

| Your finding | Now |
|---|---|
| A lost settlement was only printed, and play went on | Play closes at once, for every server in the folder and at every later start. The answer isn't shown |
| The real cost was gone | The full amount set aside still counts, and `receipts/play/stopped.json` notes the real use |
| A lost cost looked like an ordinary failure | Every request now gets one outcome on record. Ordinary failures say "kept" and why, and play goes on |
| Removing the end of the record gives budget back | Still true, and now said plainly in `docs/PLAY.md`, `README.md` and `src/runner/chain.ts`. A test named "KNOWN LIMIT" shows it |

**First live trial:** `APPROVED_PLAY_ATTEMPTS` is now required. Proposed: 10 requests in all with retries, ₹0.25 by estimate, typed only. `--microphone` is gone from the start command.

## Exact checks

| Command | Expected |
|---|---|
| `node --test test/unrecorded.test.ts` | 24 of 24, a few seconds. Your fault and everything around it |
| `node --test "test/*.test.ts"` | 696 of 696, about a minute |
| `node scripts/browser-check.ts <folder>` | 151 of 151, under a minute. Needs Chrome |
| `git diff 406c2a6 -- receipts src/decks src/config.ts fixtures` | Nothing |

## Expectations I changed in your accepted tests

All are in `test/play.test.ts`. The first two also have new names. Nothing else was removed or loosened.

1. **A record that breaks during play:** the paid answer used to be given. Now it isn't.
2. **The round through the start command** was typed and spoken. Now it is typed, and it checks that the speech address is gone.
3. **`--live --microphone`** used to start. Now it is refused.
4. **Five forged-record tests** would have passed for the wrong reason, because the line number they forged no longer fitted. Now there are 11, and each must fail for its own reason.
5. **Live approvals** in the tests now include the number of attempts.

In the Chrome check, the live part starts without the microphone. All 145 earlier checks are still there.

## Please look hardest at

1. **`finish()` in `src/web/budget.ts` and in `src/web/handler.ts`:** can a request end without an outcome and without closing play?
2. **`open()` in `src/web/budget.ts`:** can a start succeed while a cost is unknown?

## Remaining limitations

- **No command reopens live play after a lost outcome.** That is deliberate for the trial. It also happens if the server is stopped while she is thinking.
- **If the stop file can't be written either,** the server that lost track stays closed, and so does every new start. Another server that is already running notices within 30 seconds and could send a request until then.
- **The record doesn't protect against somebody who can change the files.** Only the usage in the Sarvam account is independent.
- **The rupee limit is an estimate,** not a Sarvam cap.
- Unchanged from Work Order 3: no real voice, no real phone, no other browser, facts not checked, this computer only.

## Decision after your retest

Whether the owner may run the first live trial with exactly these limits. Run 2, the second computer-voice stage, the human speech test and live speech stay unused.
