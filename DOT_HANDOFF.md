# Handoff to Dot: Work Order 3, one playable round

**Status: ready for your review. Everything ran offline or against a pretend Sarvam. Live play is built but has never been run.** Stopping here, before any new live authorization.

Code to test: `b0e2913`. The commit after it adds only this file and `evidence/work-order-3/`.

## Try it

```powershell
npm start
```

Open http://127.0.0.1:4180. No key, no installs. `docs/PLAY.md` explains the rest.

## Exact checks

| Command | Expected |
|---|---|
| `node --test "test/*.test.ts"` | 660 of 660, about a minute |
| `node scripts/browser-check.ts <folder>` | 145 of 145, about 40 seconds. Needs Chrome |
| `git diff 3db8812 -- receipts/ledger.jsonl receipts/run-1-20261225105059198.json` | Nothing |
| `git diff 406c2a6 -- receipts src/decks src/config.ts fixtures` | Nothing |

Without a folder, the browser check overwrites `evidence/work-order-3/`. Results in detail: `evidence/work-order-3/REPORT.md`.

## One test was reversed on purpose

Work Order 2 had a test that **no way to go live exists** in the page server. Work Order 3 asks for one, so the test had to go. In its place, `test/web.test.ts` checks that only the start command can reach the network and only the gate and the start command name the key. `test/play.test.ts` checks that the plain start never looks at the key, and that `--live` stops if any single condition is missing.

## Please look hardest at

1. **`src/web/budget.ts`**: can anything be sent without a reservation, or after the record is damaged?
2. **`src/web/handler.ts`**: can a request carry the card, a prompt, a model or an address?
3. **`tellHeard()` in `src/client/app.ts`**: the only way spoken words reach her. Is there a second one?
4. **The wording on screen**: does anything suggest that she checks facts, or that speech was validated?

## Remaining limitations

- **Never run live.** How Prism behaves in this page, its speed and its real cost are unknown.
- **No person's voice was tested,** and no real microphone. Negation is untested, so the page makes you read the words first.
- **The offline stand-in looks for a few words.** Its guesses show that the page works, nothing more.
- **Facts are not checked.** The approved points are only shown.
- **This computer only.** Players are told apart by address, and the spending record is a local file. A program on the same computer could imitate the page. A public version needs its own design.
- **The rupee limit is an estimate,** not a Sarvam cap.
- **Only Chrome on Windows was tested.** The phone results are Chrome at phone size, not a phone.
- **No screen reader was tried.** The spoken summaries were checked as text only.

## Decision for you and the owner

Whether to allow a first live round, typed only. Proposed: **at most ₹2, estimated before GST**, with `--live` and without `--microphone`. A typed line cost about ₹0.002 in Run 1. The program would allow up to 300 attempts.

Run 2, the second computer-voice stage and the human speech test remain unused.
