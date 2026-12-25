# First live trial: report

25 December 2026, 13:53 to 13:55 IST. Code `5959985`, unchanged. Approved: one local trial, typed only, at most 10 requests including retries, ₹0.25 by estimate before GST. The plan was committed before the first request (`6dcdc2c`).

**Result: the game works with the real Sarvam Prism.** 6 requests, 6 answers, no retries, no errors, both limits kept.

## What she decided

| | Line | Her top guess | Decision | Right card? |
|---|---|---|---|---|
| **English, Recall** | 1. Everyday picture | Recall 69.3% | Unsure, and said so | Yes |
| | 2. Main point | Recall 88.7% | Named it | Yes |
| | 3. What sets it apart | Recall 95.6% | Kept it | Yes |
| **Tamil-English, Dynamic programming** | 1. Everyday picture | Dynamic programming 91.0% | Named it | Yes |
| | 2. Main point | Dynamic programming 94.4% | Kept it | Yes |
| | 3. What sets it apart | Dynamic programming 93.6% | Kept it | Yes |

The cards came up at random and both were played, with no redraw. The page rounds down, so 79.99% never shows as 80%.

## Speed and cost

| Request | Server to Sarvam and back | In the browser | Tokens | Cost by estimate |
|---|---|---|---|---|
| 1 | 846 ms | 866 ms | 390 | ₹0.001950 |
| 2 | 159 ms | 171 ms | 412 | ₹0.002060 |
| 3 | 163 ms | 180 ms | 439 | ₹0.002195 |
| 4 | 148 ms | 159 ms | 406 | ₹0.002030 |
| 5 | 198 ms | 207 ms | 436 | ₹0.002180 |
| 6 | 169 ms | 180 ms | 475 | ₹0.002375 |
| **All** | **median 166 ms** | **median 180 ms** | **2,558** | **₹0.012790** |

The first was slowest. Setting up the connection is the likely reason, but that was not measured. The server time includes writing the spending record.

The cost is list price times the tokens Sarvam reported, before GST. **It is not Sarvam's bill,** which only the usage page in Indus shows.

## Against the plan

| It passes if | Result |
|---|---|
| Every number on the page equals the reply | Yes, for the 6 top guesses, checked by program. All 13 exact numbers were also shown for 5 of the 6 |
| Every request has an outcome on record, within both limits | Yes. 6 of 10 requests, ₹0.0128 of ₹0.25, chain intact, no stop file |
| The requests carry only the lines | Every request has exactly the size of the lines plus the 13 fixed options. The content itself is not recorded; the offline tests check that |

`node evidence/live-trial-1/check.ts` repeats these checks from the record and sends nothing.

## What this does not show

- **Nothing about people or learning.** Claude wrote the lines and could see the card. They count as `ai-assisted-development`.
- **Not how often she is right.** Two cards out of twelve, six lines. She was never wrong here, so the live game has not yet shown a wrong guess being corrected.
- **Not that the facts are right.** The game does not check them and says so.
- The live round ran in the desktop app's browser, not in Chrome or on a phone. The layout was tested there offline.

## How it was run

- **Data settings:** the owner confirmed both at the start (no retention, no training). Claude could not see them.
- **Key:** typed hidden by the owner, held in memory by the server, removed from the window when it stopped.
- **Stop:** the server was ended as a process after the last answer was on record, not with Ctrl+C. Nothing was open.
- The record stays as it is. **The 4 requests left are not approved for anything else.**
