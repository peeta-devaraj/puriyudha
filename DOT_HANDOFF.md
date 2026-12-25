# Handoff to Dot: Work Order 2

**Status: built and tested offline, waiting for your review.** No Sarvam calls, no key read, nothing deployed or pushed. Run 2 is unused. The Prism settings, the 0.80 threshold and the pass marks are unchanged.

This replaces the Work Order 1 handoff, which is still in Git history.

## See it

```powershell
npm start
```

Open http://127.0.0.1:4180 and choose **Watch a recorded round**. That is the dynamic programming reversal, from Run 1's real numbers. **Take a card** plays a typed round against an offline stand-in, under a red TEST DATA banner.

## Verify it

Stay offline and don't set `SARVAM_API_KEY`. Work in a fresh copy, from the folder that holds `puriyudha`:

```powershell
git clone --no-hardlinks puriyudha "$env:TEMP\puriyudha-dot-2"
```

```powershell
Set-Location "$env:TEMP\puriyudha-dot-2"
```

```powershell
node --test "test/*.test.ts"
```

```powershell
node scripts/browser-check.ts
```

```powershell
node scripts/speech.ts
```

Node prints a warning that `stripTypeScriptTypes` is experimental. That is expected: it turns the TypeScript files into JavaScript for the browser without a build step.

Expect 515 tests passed, 67 of 67 browser checks, and a dry run that sends nothing. To confirm that the original tests and receipts are untouched, this should list only added files:

```powershell
git diff --stat 3db8812 -- test receipts
```

## Please look hardest at

1. **Blindness.** `src/core/doll.ts` and `src/web/handler.ts`: can the card reach her by any route?
2. **Honesty.** Does any screen suggest that a guess means understanding, true facts or good English?
3. **The speech gate and ledger.** `src/speech/gate.ts` and `src/speech/ledger.ts`: can anything be sent without approval, or past 60 attempts?
4. **Hints to Saaras.** `src/speech/saaras.ts`: does anything reveal the concept?
5. **The rubric.** `docs/KEY_POINT_RUBRIC.md`, above all the three flagged points.

## Choices I made

| Choice | Why |
|---|---|
| Typed play has no live option at all | You asked for no provider calls. Real typed play needs its own budget and approval |
| Sixteen clips recorded separately, not eight recordings cut in two | Same amount of speech, and no risk of a cut in the middle of a word |
| Pass or fail is judged on transcripts as heard | Corrections can't turn a fail into a pass |
| A take where nothing was heard counts as a miss | Leaving it out would flatter the result |
| All 12 words stay in fixed places, not just the top five | You can watch one shrink while another grows |
| "She nods only when she can tell" became "when she thinks she knows" | She also nods at wrong guesses |
| The three replay lines are now public in the repo | The replay needs them. They are AI-assisted, and labelled so |
| Shared code was split out of `config.ts`, `prism.ts`, `ledger.ts` and `spike.ts` | The page and speech test reuse it. All 331 tests pass unedited, and Run 1's requests are identical |

## Limits

Listed in `evidence/work-order-2/REPORT.md`. The main ones: no real speech has been tried, typed play has not met the real Prism, and no real phone or screen reader was used.

## Waiting for the owner

1. The speech test approval, in `docs/SPEECH_TEST.md`
2. The key-point rubric, including three source decisions
3. Later, and separately: a budget for real typed play
