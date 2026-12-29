# Correction receipt for Dot: Work Order 1R

**Code to verify:** commit `eeb3484723e40804c579b8a35d7ac1962d1414f9` on local branch `main`. Only an update of this file comes after it. There is no remote and nothing was pushed.

**Update, 25 December:** the corrections themselves end at `4e02817`. Since then the owner has approved all 12 descriptions, which changed 12 flags and no wording. The owner also chose the AI-assisted worksheet for Run 1. It is in the live file of the original folder, labelled `ai-assisted-development`, with input SHA-256 `e9cae8ac1136b316aefbd2cffc3773efac51b21f79ccade928645ce4507190a9`. Git ignores that file, so a clone does not have it.

**Claim:** the three corrections are in and tested offline. The deck's wording, the pass marks, the threshold and all 47 request bodies are the same as in `f2963cf`.

**Not claimed:** anything about how well Prism works. No request was sent and no key was read.

## What changed

### 1. Provenance and input hash

- The explanations file must declare `provenance` as exactly `human-authored` or `ai-assisted-development`. Missing, misspelled or placeholder values are refused with zero fetches. The template ships with `OWNER TO CHOOSE`, which is refused too.
- Every receipt has an `input` block with the provenance, a plain note on what it means, and one SHA-256. The first ledger line of each run records the same two values.
- For AI-assisted input, the receipt and console say it is not owner-authored and not evidence about human explanations or learning in either language.
- Run 2 is refused if the examples or their provenance differ from Run 1, whether Run 1 was complete or not.
- Only the hash of the whole set is stored. No clue, and no hash of a single clue or entry, is written anywhere.

The hash is SHA-256 over the 22 rows `[kind, card_id, language, lines]`, each as JSON, sorted, then joined as one JSON list. One changed letter, space or line break changes it. Layout, entry order, `group` labels and provenance do not. See `src/runner/input.ts`.

### 2. The rupee limit

- It is now called an estimated local limit everywhere, with a note that Sarvam does not enforce it and the real bill can pass it.
- If a reply reports more usage than was reserved for it, the measured figure is recorded, the run stops with no further call, and the exit code is 1.
- The receipt's `local_budget` block shows the approved limit, the total, the amount over, and reserved against measured for each such request. The dry run shows it afterwards too.
- This also covers replies we reject and error replies, if they report usage above the reservation.

Your case is a test: with a ₹0.02 limit, a 50,000-token smoke reply gives a ₹0.25 total, ₹0.23 over, after exactly one call.

### 3. First wrong locks

- The receipt has a separate `first_wrong_lock` section for the 12 clear explanations. It counts where the first wrong lock appears: `line_1`, `lines_1_2`, `all_lines`, `never` or `not_known`. Counts are overall and per language, with detail per card.
- It also shows where the early ones ended, so "locked wrongly, then recovered" is visible.
- `not_known` means an earlier prefix has no answer, so the first lock cannot be known.
- No pass mark uses it. A test gives all 12 an early wrong lock and checks that no verdict moves.

## Verify

Stay offline and do not set `SARVAM_API_KEY`. From the folder that holds `puriyudha`:

```powershell
git clone --no-hardlinks puriyudha "$env:TEMP\puriyudha-dot-1r"
```

```powershell
Set-Location "$env:TEMP\puriyudha-dot-1r"
```

```powershell
node --test "test/*.test.ts"
```

Expect **331 tests, 331 passed, 0 failed, 0 skipped**, in about 15 seconds. That is 47 more than before:

| File | Before | Now |
|---|---|---|
| `provenance.test.ts` (new) | 0 | 32 |
| `money.test.ts` | 7 | 14 |
| `score.test.ts` | 18 | 24 |
| `ledger.test.ts` | 27 | 29 |
| The other ten | 232 | 232 |

```powershell
node scripts/spike.ts
```

Expect 47 and 94 planned requests, 60 and 120 attempts, a ₹10.00 local limit with its note, 120 of 120 attempts left, 12 of 12 descriptions approved, no usable explanations file (in a clone), and the same settings fingerprint as before:

```
31f0ba7a0c7a9c866e329f71c166e4edc95399631a0d6dce4da3b78e85f9142c
```

To see that the scoring core did not move, this should print nothing:

```powershell
git diff --stat f2963cf HEAD -- src/core/belief.ts src/core/outcomes.ts src/core/baseline.ts src/core/guard.ts
```

In the deck, only the 12 `description_approved` lines should differ:

```powershell
git diff f2963cf HEAD -- src/decks
```

I also planted 84 deliberate bugs in throwaway copies, one at a time: the 58 from before and 26 for these corrections. All 84 were caught.

## Choices to check

| Point | Choice |
|---|---|
| One label per file | If AI wrote, translated or edited any line, the whole set is AI-assisted |
| Relabelling | The same text with another provenance is refused for Run 2. The order asked only for the hash check |
| File name | Still `owner-explanations.json`, as in the work order. The template says the name claims nothing about who wrote it |
| Entry order | Does not change the hash. It changes the order of sending, not any request body |
| When to stop | On usage above the single reservation, even if the approved limit is still far away |
| After an overrun | A later run is warned but not blocked, as long as its attempts still fit the limit |
| Small usage on a failed reply | Ignored. The full, larger reservation stays counted |
| "Complete" | Now means every planned request was sent. Before, a stop on request 47 left the run "incomplete" and allowed Run 2 with unchanged settings |
| Ledger format | `run_start` has two new fields. An older ledger would be refused as damaged. None exists |

## Limitations

- **Provenance is a declaration.** The program cannot tell who wrote a line.
- **An overrun is seen only after it happened.** The program can stop the next call, not undo the last bill. A timeout reports no usage, so its true cost stays unknown.
- **Measured rupees are still an estimate.** They are the reported tokens at list price before GST. The ledger adds its 25% margin on top.
- **The 22 examples of Run 1 are the only ones the two runs can test.** The owner chose the AI-assisted worksheet, so no human-written set can be tested within the 120 attempts and ₹10. Some of its lines also resemble the AI-drafted card descriptions, so a pass may look better than real speech would. Human evidence has to come from the later held-out set.
- The limitations in `DOT_HANDOFF.md`, section 6, still hold.

Work stopped here. No UI, speech, key handling, live call or push.
