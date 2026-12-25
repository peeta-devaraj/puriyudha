# Work Order 2: evidence

25 December 2026. Code tested: commit `bcc0846`. Everything ran offline. **No request went to Sarvam, no key was read, and nothing was deployed, published or pushed.**

## Results

| Check | Result |
|---|---|
| All tests | **515 of 515 passed** |
| The original 331 tests | Passed, and none of their files changed since `3db8812` |
| Real browser (installed Chrome) | **67 of 67 checks passed**, at 1280 × 800 and 390 × 844 |
| Run 1's 47 request bodies, settings fingerprint and pass marks | Identical to before |
| Run 1 receipt and ledger | Unchanged since `3db8812`. Run 2 is unused |
| Planted bugs | 94 planted, 92 caught |

Two planted bugs were not caught because they change no result. A second check refuses the same thing: the request builder also stops a sixth line, and a cut-off ledger line is also not valid JSON. The first pass caught 86. The other 6 showed real gaps in the tests, which were closed.

## A. Speech test runner

| Asked for | Evidence |
|---|---|
| Four concepts, English and Tamil-English | One concept from each group of look-alikes, fixed before any recording exists |
| `codemix` and `translate` on identical clips | A test compares the bytes of all 8 pairs |
| No target-derived hints | A test searches every Saaras request (address, headers, fields and sound) for every card name. The test clips have the concept in their hidden titles |
| Editable transcripts before Prism hears them again | Corrections go in a private text file. `--review` shows both versions. Only changed ones are sent |
| Hearing and deciding measured separately | Separate in the receipt, never added into one score |
| 60 attempts and ₹5, separate and cumulative | Own ledger and own approval variable. Run 1's budget does not open it |
| Private and untracked | `speech-private/` is ignored. A test searches receipts, ledger and screen output for transcript words |

**Not known yet:** how Saaras really behaves. The pretend one follows the public documentation read today.

## B. The typed round

| State | When | Screenshot |
|---|---|---|
| Uncertain | No concept reaches 0.80 | `desktop-2-uncertain.png` |
| Likely concept | She names your card | Covered by checks |
| Wrong guess | She names another card. The round goes on | `desktop-3-wrong-guess.png` |
| Revised guess | She names a different concept than before | `desktop-4-revised-guess.png` |
| Finished | Only when you press Finish | `desktop-5-look-back.png` |

- **The replay shows Prism's saved numbers** from the untouched receipt: recursion 89.0%, then dynamic programming 93.6% and 95.4%. It is labelled as recorded on every screen and asks nobody anything. The three requests rebuilt from its lines have exactly the sizes in the ledger.
- **She can't know the card.** The code for her reactions has no way to receive it. The page sends only `{"lines": [...]}`, and the server refuses anything more.
- **One input path.** The same text gives the same result whether typed, recorded or a confirmed transcript. An unconfirmed transcript goes nowhere.
- **No live option exists in the page server.** Typed play uses an offline stand-in under a red TEST DATA banner.

## C. The look back

- Recognition and facts are separate sections. Facts have one possible label, "Not checked", whatever she guessed.
- A false statement that points to the right card is reported as recognised, with its facts unchecked. A test covers this.
- `docs/KEY_POINT_RUBRIC.md` covers all 36 key points. **Three are not supported by the page their card links to** and need a decision.

| Trouble | What happens |
|---|---|
| Forbidden word, or an order to her | Struck out with a reason. No trace in later requests, and it doesn't use up a line |
| Missing detail | Not judged. Facts say "Not checked" |
| Senseless reply | Thrown away. Nothing scored |
| Timeout or no connection | The line stays. Try again or take it back |
| Late reply after starting over | Ignored |

## What this does not show

- **Nothing about typed play with the real Prism.** Only the replay contains real replies, and its lines are AI-assisted development examples.
- **Nothing about learning,** understanding or English ability.
- **The order check is a short list of patterns.** It keeps play honest, and rewording can get past it. The real protection is that a reply can only be a set of numbers over 13 fixed options.
- Chrome only. The phone size is emulated: no real phone, on-screen keyboard or Tamil keyboard was tried, and no screen reader was run.
- She was not tested with Tamil script typed into the page by a person.

## Run it again

```powershell
node --test "test/*.test.ts"
```

```powershell
node scripts/browser-check.ts
```

The second takes about 30 seconds and replaces the screenshots in this folder.
