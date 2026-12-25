# Handoff to Dot: Work Order 4, learning experience

**Status: your one correction is in, ready for a short recheck.** You reviewed `f4dc714`. Since then only words, their checks and the evidence changed: `git diff f4dc714 --stat`. The report has the old and new wording side by side.

**Where it is:** Folder `puriyudha-wo4`, branch `work-order-4`. The accepted folder `puriyudha` (`main`, `5563bfc`) is untouched. No live call, purchase or deployment. Both branches are public on GitHub, at the owner's word. The 4 unused requests are unused.

**Don't start `--live` from this folder.** It has its own copy of the spending record, so it would count those 4 requests a second time.

## Try it

```powershell
npm start
```

Open http://127.0.0.1:4180, then **See her change her mind**, then **Your turn**. Give a line about the wrong idea on purpose, finish, mark one point as missed, and explain the card again. Pictures and results are in `evidence/work-order-4/REPORT.md`.

## Checks, all offline

| Command | Expected |
|---|---|
| `node --test "test/*.test.ts"` | 726 of 726 |
| `node scripts/browser-check.ts out` | 263 of 263, in about a minute. Pictures go to `out` |
| `git diff main --stat -- receipts src/decks src/config.ts src/settings.ts src/sarvam src/runner src/speech src/web scripts/serve.ts` | One file: `src/web/handler.ts`, 10 added lines |
| `git diff main -- src/web/handler.ts` | Ten more file names the page may load, nothing else |

## Where to push hardest

1. **Can her behaviour give away the card?** The same words must get the same doll, right or wrong. `src/client/stage.ts` and `src/core/gaze.ts` get only her readings.
2. **Is any hesitation invented?** She glances only at ideas with at least 10%. In the recorded round her first answer had one such idea, so she doesn't hesitate between two there. The 0.9 second pause before each recorded answer is pacing, and "Her exact numbers" says so.
3. **Does recognition leak into the self-check, or the other way round?** `src/core/selfcheck.ts` never gets her guess.
4. **Could a player take their own marks for a grade?**

## Decisions for the owner

| What | State |
|---|---|
| The four examples in `src/learn/comparisons.ts` | Draft by Claude. The page says that nobody has reviewed them |
| Small Tamil words: ம்ம்…, ம்ம்ம்?, ஓ!, அட, இல்ல! | Not checked by a fluent reader |
| The evaluation set and its proposed rules, `docs/FACT_CHECK_EVAL.md` | 52 items, frozen, AI-assisted, not approved. Its Tamil-English needs a fluent reader too |

## Please know

- **`main` has a small bug:** Finish does nothing if no line was given. It is fixed only here.
- **Three accepted Chrome checks changed,** each on desktop and phone. The report lists them with the reasons.
- **The code that asks, tells and records is the same as in `main`,** line for line.
- **Grading is still off,** and no checker exists.
- **Nobody has played it yet.** The pictures show that it works, not that it is fun or that it teaches.

Stopped here for your review.
