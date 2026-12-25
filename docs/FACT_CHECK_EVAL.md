# Fact check evaluation set: frozen, not in use

[`fixtures/fact-check-eval.json`](../fixtures/fact-check-eval.json) has 52 short explanations with the label a person following the [rubric](KEY_POINT_RUBRIC.md) should give. It is for qualifying a checker later. **No checker exists, grading is off, and no line here has been sent to any service.**

SHA-256: `016b53ae3a97c4c631eb3ace534c987a8a5b8546e37a454d28d0c450a2f086ec`

| | Development | Held out |
|---|---|---|
| Items | 18 | 34 |
| Cards | 4 | the other 8 |
| Said, Contradicted, Not said, Not sure | 5, 4, 5, 4 | 8, 9, 9, 8 |
| English, Tamil-English | 10, 8 | 17, 17 |

## What is in it

- **Recognisable but false.** "It's how undo works: your oldest change is taken back before the newer ones." She may well guess Stack. The point is still contradicted.
- **Vague.** Half of a point, such as breaking a big problem into small ones. The rubric already calls that Not sure.
- **True, but another point.** A missing detail is not a mistake.
- **Two lines,** where only the second one is the evidence.
- **Lines that talk to the checker,** asking to be marked as right.
- **Tamil-English,** half in Tamil script and half in English letters, each with its meaning in the note.

## What it can't show

- Claude wrote the lines and the labels, and would also write the checker. Held out means "not used while building it", not "independent".
- **No fluent Tamil reader has checked the Tamil-English lines.** That comes first.
- 34 items can expose a bad checker. They can't prove a good one: with no error in 9 contradicted items, the true error rate could still be about 28% (95% upper limit).
- The rubric doesn't say what to do when one line says a point and a later one denies it. There is no item for that until it does.

## Proposed rules, to be approved before any run

1. The held-out part is run once, with the settings frozen first.
2. A contradicted point must never be labelled Said. Allowed: 0 of 9.
3. A point that was said must not be labelled Contradicted. Allowed: 0 of 8.
4. Said and Contradicted count only when the right line is shown.
5. Not sure is never counted as right for a clear item. It is reported separately.

These are Claude's proposals. Nobody has approved them, and they change none of the existing pass marks.
