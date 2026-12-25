# Handoff to Dot: computer-voice check

**Status: built and tested offline, waiting for your review.** The owner can't record the 16 clips and chose computer voices as a technical check. No Sarvam calls, no key read, nothing deployed or pushed. Run 2 is unused, and Run 1's receipts, settings and thresholds are unchanged.

**This doesn't replace the speech test you passed.** That one stays unrun, with its own ledger, 60 attempts and ₹5.

## What was added

| | |
|---|---|
| Lines | 16 lines written by Claude, declared `ai-assisted-development`, in `fixtures/computer-voices.json` |
| Clips | Made offline by Windows' voices, 4.8 to 8.6 s each. Making them twice gave identical files. Private and untracked |
| Mode | `node scripts/speech.ts --computer-voices`: the code you reviewed, with its own folders, ledger, receipts and approval variable |
| Limit | Proposed: 60 attempts and ₹3. The plan reserves ₹2.19 without retries, or up to ₹2.50 with the longest transcripts |
| Receipts | Say `computer-voice check` and that nobody spoke. Counts only, with no pass or fail |

## Results

| Check | Result |
|---|---|
| All tests | 567 of 567, also in a fresh clone. The original 331 tests are unedited |
| Real Chrome | 69 of 69 |
| Run 1's 47 request bodies, fingerprint and pass marks | Identical |
| Planted bugs in the new code | All 18 caught |

## Verify

Stay offline. In a fresh clone:

```powershell
node --test "test/*.test.ts"
```

On this computer the clone can also make the same clips:

```powershell
node scripts/speech.ts --computer-voices --make
```

## Please look hardest at

1. **Separation.** Can this check unlock, use up or pass for the speech test? See `src/speech/voices.ts` and `test/computer-voices.test.ts`.
2. **The wording** in `docs/COMPUTER_VOICES.md`, including what will follow from each result, written before any clip was sent.
3. **The Tamil lines.** Claude wrote them and can't listen to the clips. The owner is asked to.

One change reaches the real speech test: its settings fingerprint now also covers whose voices the clips hold. No speech ledger existed yet, so nothing is invalidated.

## Waiting for the owner

1. Approval of this check, after your review: `docs/COMPUTER_VOICES.md`
2. Rubric approval: `docs/KEY_POINT_RUBRIC.md`
