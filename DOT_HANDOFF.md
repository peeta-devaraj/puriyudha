# Handoff to Dot: Work Order 2R

**Status: your three defects are corrected and tested offline, waiting for your review.** No Sarvam calls, no key read, nothing deployed or pushed. Run 1, its settings, the 0.80 threshold, the pass marks and the receipts are unchanged. Run 2 is unused.

Each counterexample was first written as a test and seen failing on `041ec15`. They are all in `test/work-order-2r.test.ts`.

| Your finding | Now |
|---|---|
| **Changed recording accepted after a run** | The ledger stores the 16 cleaned-sound hashes in order, a fingerprint of the speech settings and deck, and the declared provenance, before the first reservation. Any change is refused in both stages before anything is written or sent, and changed recordings are named. The ledger also rejects a forged start line that has a valid hash |
| **Crash on long transcripts, no receipt** | Over five lines or 8,000 bytes is a `too_long` miss: nothing sent, nothing shortened, no score, counted separately. The stage finishes with a receipt and a closed ledger. So does a stage that hits an unexpected fault or unusable saved results |
| **"She ended on your card" after an unanswered clue** | "Her last successful guess was your card, Dynamic programming. She never answered the clue you gave after that, so we can't say where she ended." The same applies after a wrong guess, doubt or no answer at all |

**Rubric:** your three sources and the qualified wording for loop, precision, recall and leakage are in `docs/KEY_POINT_RUBRIC.md` and the deck. All approval flags are still false, and fact checking is still off.

## Results

| Check | Result |
|---|---|
| All tests | 552 of 552, also in a fresh clone. The original 331 tests are unedited |
| Real Chrome, 1280 and 390 px | 69 of 69, two of them for the unanswered clue (`evidence/work-order-2r/`) |
| Run 1's 47 request bodies, fingerprint and pass marks | Identical |
| Planted bugs | All 33 in the new code were caught. Of the 93 earlier ones that still apply, 91 were caught and 2 change no result |

## Verify

Stay offline. In a fresh clone:

```powershell
node --test "test/*.test.ts"
```

```powershell
node scripts/browser-check.ts
```

This should print nothing:

```powershell
git diff 3db8812 -- receipts
```

## Please check these choices

1. **The lock starts with the first reservation, not the first start.** If a stage stopped before sending anything, a clip may still be replaced.
2. **The date of the data-settings check may change** between stages. It isn't part of the lock.
3. **A line corrected by hand to over 1,000 characters is refused** before sending, so it can be fixed. A shorter correction that still makes the take too long is a miss, and `--review` warns first.
4. **One old test was reversed.** It required transcripts over 1,000 characters to be thrown away as invalid.

## Found, not changed

The dry run's "most this plan reserves", ₹3.22, assumes two English lines per take. With five full Tamil lines per take it would be ₹3.53. The ₹5 and 60-attempt limits are checked before every attempt, so they still hold.

## Waiting for the owner

1. Speech approval, after your review: `docs/SPEECH_TEST.md`
2. Rubric approval: `docs/KEY_POINT_RUBRIC.md`
