# The kickoff test of Sarvam Prism, and every limit

Before the game was built, one question had to be answered: can Sarvam Prism tell which of 12 ideas a person is describing? **Run 1 on 25 December 2026 answered 47 of 47 requests and passed all six marks.** The explanations were AI-assisted, so this shows that the pipeline works and nothing about learning. The results are in `SARVAM.md`.

## Limits of the kickoff test

The speech test has its own ledger and its own limits: 60 attempts and ₹5. So does the computer-voice check: 60 attempts and ₹3. So would the recordings of her voice: 200 attempts and ₹10 at most, of which the owner approved ₹5 and 55 attempts used ₹4.145. So would the translations of the game: 1,000 attempts and ₹60 at most. The owner approved ₹60, and 854 requests used ₹46.02 by our own careful count. Live play has its own too. The owner approves its number of requests and its rupees at the start, and 10 requests and ₹0.25 are proposed for the first trial. See `PLAY.md`.

**None of these ledgers protects against somebody who can change the files.** They catch accidents. Whole lines removed from the end, or an older copy put back, are not noticed.

| | One run | Both runs together |
|---|---|---|
| Planned requests | 47 | 94 |
| Most attempts, retries included | 60 | 120 |
| Estimated local limit before GST | | ₹10 |

**The rupee limit is an estimate, not a guarantee.** It lives on this computer and is worked out from request sizes and list prices. Sarvam has no such cap, so one oversized bill can pass it. The program reserves an estimate in `receipts/ledger.jsonl` before every attempt and refuses an attempt that would not fit. If a reply reports more usage than was reserved for it, the measured figure is recorded, the run stops there and the receipt shows the gap.

## Who wrote the explanations

The explanations file must declare its `provenance` as exactly one of these:

| Value | Meaning |
|---|---|
| `human-authored` | The owner wrote every line without AI |
| `ai-assisted-development` | AI wrote, translated or edited at least one line |

Without a valid value, live mode refuses to start. Every receipt records the value and one SHA-256 of the whole set, never the text. The program cannot check who really wrote a line.

**Results on AI-assisted input only show that the pipeline works.** They are not evidence about human explanations or about learning in either language.

## Live mode of the kickoff test

Only the owner runs it. It refuses to start unless all of these hold:

- `--live` and `--run 1` or `--run 2`
- `SARVAM_API_KEY` is set, and `APPROVED_BUDGET_INR` is above 0 and at most 10 for both runs together
- every card has `description_approved: true`
- `fixtures/owner-explanations.json` declares its provenance and has all 22 entries, with 3 to 5 lines each
- no clear or pair entry says its own card's name
- no other run is in progress, and the ledger is intact

Run 2 also needs a run 1 that was used, `--change-note "what changed"`, and the same explanations with the same provenance as run 1. If run 1 was complete, the settings must have changed too. **So the set you use for run 1 is the only set the two runs can test.**

Do both runs from this one folder. The ledger lives here, and a second copy of the folder would start its own count.

If a run is killed, `receipts/run.lock` stays behind on purpose. Check that nothing is running, then delete it.
