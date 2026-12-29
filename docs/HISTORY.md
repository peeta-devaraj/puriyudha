# How it was made

Five days, from 25 to 29 December 2026. The idea, a plan and the pass marks of the first test were written on 24 December. The first line of code is from the 25th.

## Who did what

| Who | Job |
|---|---|
| **The owner**, [peeta-devaraj](https://github.com/peeta-devaraj) | Chose the idea. Approved the twelve descriptions, the spending and what went public. Chose her voice, and typed in the Sarvam key |
| **Claude**, an AI (Claude Code) | Wrote the code, the tests, the drafts of the cards and these documents, and corrected the translations |
| **Dot**, a second AI | Reviewed the work until 25 December without having written it, and could send it back. It often did. Since then nobody but Claude and the owner has checked anything |

The commit messages say what changed and why. Files with "work order" in their name are from this back and forth and are kept as they were written.

## Day by day

| Day | What happened |
|---|---|
| **25 December** | First the question whether Prism can do this at all: [47 requests, six pass marks fixed the day before, all passed](SARVAM.md#what-was-measured). Then the typed round, the doll, the recorded round, a check with computer-made voices, the first live round with 6 requests, looking back and trying again, and a version for the internet |
| **26 December** | The recorded round went online. Then her voice, with Bulbul, and ten Indian languages, with Sarvam 105B and Sarvam Translate |
| **27 December** | The languages moved to the first screen |
| **28 December** | The spending limits were attacked, one fault was fixed, and live play opened to everybody. About 75 real questions. The demo film. In the afternoon a player wondered what she says to the wrong choice, so the recorded round shows that now too |
| **29 December** | One command to play with your own key, and these documents |

## What went wrong, and what it changed

Most of what is good about this project started as a mistake somebody found.

| What was wrong | Found by | Now |
|---|---|---|
| The page praised "The sky is painted purple on Tuesdays." as an explanation, because the player had marked it as one | Dot | A mark is always told as the player's own word |
| Live play went on when the cost of a reply couldn't be written down | Dot | It closes at once and stays closed |
| Two visitors with the same random number could cancel each other's request in the record | Dot | The counter gives out the numbers, each one once |
| The closed site said "LIVE. Sarvam Prism is guessing" | Dot | It says RECORDED DEMO ONLY |
| 105B left out one text in a list, and every later translation stood one place too early. Each one looked fine alone | Claude, by reading the Hindi | 105B repeats the English beside each translation, and a pair that doesn't match isn't used |
| A visitor who left at a busy moment could close live play for everybody | Claude, by attacking the limits | A question that is late starts no further request |
| The recorded round called its card "yours" | Claude | It says whose card it is |

## Kept from the work

| Paper | About |
|---|---|
| [WORK_ORDER_1R_RECEIPT.md](history/WORK_ORDER_1R_RECEIPT.md) | The corrections before the first request |
| [WORK_ORDER_5R_HANDOFF.md](history/WORK_ORDER_5R_HANDOFF.md) | The last handoff to Dot, about the spending record. It was never answered |
| [KEY_POINT_RUBRIC.md](KEY_POINT_RUBRIC.md) | The 36 key points, with their sources |
| [SPEECH_TEST.md](SPEECH_TEST.md) | A test with a person's voice. Prepared, never run |
| [COMPUTER_VOICES.md](COMPUTER_VOICES.md) and [its results](COMPUTER_VOICES_RESULTS.md) | What was done instead |
| [FACT_CHECK_EVAL.md](FACT_CHECK_EVAL.md) | A test set for a fact checker that was never built |
