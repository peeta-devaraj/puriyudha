# Puriyudha?

**புரியுதா? "Do you get it?"** A Sarvam Year-End Hackathon entry for Learn a New Skill.

You explain a concept without naming it. A listener holds a probability for every concept in a deck, and nothing tells her which one is yours.

## What is here so far

Only the offline core and the test runner for the kickoff test. There is no app, no speech and no server yet. **Nothing in this repo has called Sarvam.**

The kickoff test asks one question: can Sarvam Prism pick out which concept a person is describing, and hold back when the description is vague? It is a blind classification test. Passing it would show that the words pointed to one option on a list. It would not show human-like understanding.

## Run it

You need Node 24 or newer. There is nothing to install.

```powershell
node --test "test/*.test.ts"
```

```powershell
node scripts/spike.ts
```

The second command is a dry run. It prints the planned requests, the limits, the likely cost and what the ledger says is left. It sends nothing and reads no key.

## The blind rule

> For the same admitted lines and the same deck, the request is byte-for-byte identical whichever card is secret.

Only `src/core/guard.ts` may be told which card is secret. The function that builds the request takes admitted lines and the options, and has no way to receive a card. `test/blind.test.ts` compares the full request for all 12 cards.

## Limits

| | One run | Both runs together |
|---|---|---|
| Planned requests | 47 | 94 |
| Most attempts, retries included | 60 | 120 |
| Spending limit before GST | | ₹10 |

Every attempt is reserved in `receipts/ledger.jsonl` before it is sent. A crash can only overcount.

## Live mode

Only the owner runs it. It refuses to start unless all of these hold:

- `--live` and `--run 1` or `--run 2`
- `SARVAM_API_KEY` is set, and `APPROVED_BUDGET_INR` is above 0 and at most 10 for both runs together
- every card has `description_approved: true`
- `fixtures/owner-explanations.json` has all 22 entries, written by the owner, with 3 to 5 lines each
- no clear or pair entry says its own card's name
- no other run is in progress, and the ledger is intact

Run 2 also needs a run 1 that was used and `--change-note "what changed"`. If run 1 was complete, the settings must have changed too.

Do both runs from this one folder. The ledger lives here, and a second copy of the folder would start its own count.

If a run is killed, `receipts/run.lock` stays behind on purpose. Check that nothing is running, then delete it.

## Files

| File | Job |
|---|---|
| `src/config.ts` | Every setting, limit and pass mark |
| `src/decks/cs-ml.json` | The 12 cards |
| `src/core/deck.ts` | Checks the deck file |
| `src/core/guard.ts` | Forbidden words, and which lines are admitted |
| `src/core/belief.ts` | Entropy, lock, torn pair, observed change |
| `src/core/outcomes.ts` | Sorts each result into exactly one group |
| `src/core/baseline.ts` | The non-AI comparison (TF-IDF similarity) |
| `src/sarvam/prism.ts` | Builds the request, checks the reply, sends it |
| `src/runner/plan.ts` | The 47 requests of a run |
| `src/runner/gate.ts` | The live-mode conditions |
| `src/runner/ledger.ts` | Attempts, money and the run lock |
| `src/runner/run.ts` | Sends a run and knows when to stop |
| `src/runner/score.ts` | Counts outcomes and applies the pass marks |
| `src/runner/receipt.ts` | One JSON record per run, with no explanation text and no key |
| `scripts/spike.ts` | The command |

## Credits

Concept, decisions and test explanations by the owner. Code in this milestone written with Claude Code.
