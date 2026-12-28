# First test of the open public site

28 December 2026, 12:00 to 12:08 IST, on https://puriyudha.peetadevaraj.workers.dev with the real Sarvam Prism. The site was at `eb4a52d`. The owner asked Claude to test it and Claude did, with lines Claude wrote. No player took part.

**Result: rounds of your own work online, and the limits hold.** Nothing had to be fixed. About 75 questions were counted, of the 600 allowed that day.

## A round as a player

Played by Claude in a browser, first on a computer in English with the card Loop.

| Line | Her top guess |
|---|---|
| The same small piece of work happens many times. | Loop 81.8% |
| It calls a smaller copy of the same job. | **Recursion 94.3%** |
| A counter goes from one to ten, and at ten you move on to the next instruction. | Recursion 89.2% |
| Two lines with the forbidden word "iterate" | She didn't hear them. Nothing was sent |

The second line was misleading on purpose, and she fell for it. The page then said "Not this time. She ended on Recursion, and your card was Loop." After the self-check the page offered to explain it again, with the two points marked as missed or not sure. In that second try she named Loop after the first line, with 90.4%, and was at 94.3% after the second.

Then on a phone-sized screen in Hindi with the card Queue: 95.4% after one Hindi line. Nothing ran over the edge, and the browser reported no errors.

## All twelve cards, and ten languages

| Test | Result |
|---|---|
| 12 cards in English, one line and then two | 23 of 24 times she named the right card, with 80% or more |
| The other one | "Break a big question into small ones that keep coming back" for Dynamic programming. She said Recursion, 89.9%. The second line, about writing the answers in a table, brought her to Dynamic programming, 93.7% |
| Queue, once in each of ten Indian languages | 10 of 10, with 92.6% to 96.2% |
| Errors | None in 34 questions |
| Time until the answer | Usual 219 ms (median), 95% within 759 ms, longest 1,046 ms. Measured from one home connection in India |

This shows that the way to Sarvam and back works for every card and alphabet. It isn't evidence of how well she understands people: the lines are clear, few, and written by an AI that knew the cards. The lines in the ten languages say the same thing, and no speaker has checked them.

## Wrong and hostile requests

28 kinds, and all 28 were refused with the expected answer: other websites, wrong formats, too long, too large, naming the card, choosing another model, giving her orders, telling her the answer, and speech, which isn't offered online. They are refused before anything is counted or sent to Sarvam. No answer contained the key's name or an inner address.

## Crowds and visitors who leave

| Test | Result |
|---|---|
| 6 questions at the same moment | All 6 answered correctly, one after another. The last one waited 3.5 seconds |
| 14 visitors who left after 90 to 215 milliseconds, while she was thinking | 12 of them had been counted. Live play stayed open and the next question was answered |
| One address that didn't stop | Refused with "busy" once its 20 questions in that minute were used up |

How the 12 was worked out: an address gets 20 questions a minute. After the 14 had left, 8 more were answered before the first refusal, so 12 were already counted. A question whose outcome is missing would have made everybody wait and then closed live play, so all 12 outcomes were recorded.

## What this doesn't show

- What Sarvam charges. That is on the usage page of the owner's account.
- What happens at the day's limit, at the total, or when Sarvam is overloaded. That was tested only with a stand-in, in `test/online-attack.test.ts`.
- Many visitors from many addresses. Everything here came from one.
- Whether people learn from it.

The numbers are in [results.json](results.json). The four programs that asked are beside it. **They send real questions,** so don't run them for fun.
