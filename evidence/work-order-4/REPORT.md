# Work Order 4: learning experience

Branch `work-order-4`, from the accepted `5563bfc`. All offline. No request was sent to Sarvam, and none of the 4 left over was used.

## The loop

| Step | What the player does | Picture |
|---|---|---|
| Tutorial | Watches the recorded round and picks the line that tells the two ideas apart | `tutorial-1-start.png` to `tutorial-6-end.png` |
| Read | Takes a card. She covers her eyes | `desktop-02-card.png` |
| Explain | Gives a line. Lamps, light and gaze follow her numbers | `phone-03-wrong-guess.png`, `desktop-05-torn.png` |
| Discover | Sees which idea she has in mind instead, and can try a small example | `phone-04-difference-wrong-answer.png` |
| Reflect | Marks each approved point, with a line as proof | `phone-06-self-check.png` |
| What is left | Three findings, kept apart from her guess | `desktop-07-what-is-left.png` |
| Retry | Explains again, with only the open points on the card | `phone-08-second-try.png`, `desktop-09-since-last-time.png` |

The three other examples are in `phone-comparison-climb.png`, `phone-comparison-line.png` and `phone-comparison-order.png`.

`tutorial-5-change-of-mind-1.png` to `-4.png` are four moments of the same turn, a fraction of a second apart.

## Results

| Check | Result |
|---|---|
| Tests | 725 of 725 (696 before, 29 new) |
| Chrome, six parts side by side | 251 of 251 |
| Faults planted in throwaway copies | 20 of 20 noticed |
| Nine screen sizes, 320 to 1920 px wide | Nothing wider than the screen |

`browser-check.json` lists all 251.

## Chrome checks that changed

145 of the 151 accepted checks still run under the same name. Three changed, each on desktop and phone:

| Before | Now | Why |
|---|---|---|
| Enter draws a card and moves to the line | Two checks: Enter moves to the card, then to the line | The card is read first |
| Facts say "Not checked" three times | The page says nothing compares the lines with the points | The passive list is gone |
| Each of the 13 options has its number beside it | Every idea with at least 5% has its number beside it. All 13 are in "Her exact numbers", still checked against the reply | Thirteen numbers looked like a dashboard |

Some of the kept checks take an extra step to get where they were, such as skipping the self-check.

## Found on the way

**In the accepted version, Finish does nothing if no line was given.** The page throws an error, and the round stays open. It is fixed here, with a check. `main` still has it.

## What this doesn't show

- No person has played it. Whether it is joyful, or teaches anything, is unknown.
- Except for the recorded round, every guess in these pictures comes from the offline stand-in.
- The self-check is only as honest as the player.
- Checked in Chrome only, at phone size, not on a real phone.
- The page uses fonts already on the computer, so it looks a little different on other systems.
