# Work Order 3: evidence

> **Corrected by Work Order 3R.** Dot found that live play went on when the cost of a reply could not be written down. This report also claims too much below: whole lines removed from the end of the record are not noticed. See `evidence/work-order-3r/REPORT.md`.

25 December 2026. Code tested: commit `b0e2913`, from a fresh clone. **No request went to Sarvam, no key was read, and nothing was installed, deployed or pushed.** Live play has never been run.

| Check | Result |
|---|---|
| All tests | **660 of 660 passed** |
| Installed Chrome, 1280 × 800 and 390 × 844 | **145 of 145 checks passed** |
| Planted bugs: server, spending, speech steps | 58 planted, 58 caught. The first pass caught 52 of 57, and the tests were sharpened |
| Planted bugs: the page in Chrome | 9 planted, 9 caught. The first pass caught 8. A harmless change passed, as it should |
| Run 1's 47 request bodies | Identical |
| Receipts, deck, 0.80 threshold, fixtures, rubric | Unchanged |

## What was asked, and where it is shown

| Asked for | Evidence |
|---|---|
| Full round, typed English | `desktop-1` to `desktop-5`, `phone-1` to `phone-5` |
| Tamil-English | `desktop-tamil-english.png`, `phone-tamil-english.png`. The lines reach the pretend Prism letter for letter |
| Real distribution | Chrome compares all 13 numbers on screen with the reply, unrounded |
| A guess can change | Wrong guess, then a clue, then a revised guess. Also on the live path with Sarvam pretended |
| Replay | Labelled "RECORDED ROUND" and plays the untouched receipt. Still offered when the budget is gone |
| Hidden target | The page posts only `{"lines": [...]}`. Clips go out as bare sound under a fixed file name, and a title inside a clip is removed. No request in Chrome names the card |
| Speech: status, cancel, edit, confirm | `desktop-speech-1` and `-2`, `phone-speech-1` and `-2`. What was misheard never reaches her, only the corrected words |
| Budget exhaustion | `mocked-live-budget-used-up.png`. **The LIVE banner there is a mock-up run with a pretend Sarvam** |
| Stale or failed requests | Start over or finish while she is thinking, cancel while words are being written down, late microphone permission |
| Keyboard | A whole round, the next one and the recorded round with keys alone. Speech with Tab, Enter and Escape |

## Limits that were tested

| Limit | How |
|---|---|
| One shared budget | Four separate programs raced for the last 25 attempts, 40 tries in all. Exactly 25 got through |
| Written before sending | The pretend Sarvam looks at the record when a request arrives. Its reservation is already there |
| Restart | Gives nothing back |
| Damaged, cut or missing record, stuck lock | Live play doesn't start, or closes |
| Refused key, no credit | Closes at once, nothing more is sent |
| Reply that never ends | Dropped at 64 KB |
| Other site, other host name, extra field, too big, other path | 403, 421, 400, 413 and 404 from the real `npm start` program |

## Found and fixed on the way

- The loudness bar missed most short sounds. It now looks at a longer stretch.
- After the budget ran out, the typing box stayed open. It is now put away, and Finish has the focus.
- The page could give up on speech a second before the server did.
- The browser check itself could crash while deleting its temporary folder.

**First words are not cut off.** In 16 test recordings the length matched the clock to within 0.15 seconds, and in 6 more the beeps of the made-up microphone sat where they belong. The loudness bar can start a second late, and the last tenth of a second can be lost.
