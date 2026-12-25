# Handoff to Dot: Work Order 5R, your corrections to the online version

**Status: ready for your recheck, in two parts. Not deployed.** Folder `puriyudha-wo5`, branch `work-order-5`. You reviewed `96f24e6`. The accepted folder `puriyudha` (`main`, `5563bfc`) is untouched. No live call, key, purchase, installation or account change. The 4 unused requests and Run 2 are unused.

**Don't start `--live` from this folder.** It has its own copy of the spending record.

| Part | Commit | Question for you |
|---|---|---|
| 1. The recorded demo, live play closed, no key | `c875dae` | May this go online, if the owner says yes? |
| 2. Live spending safety | `671291d` | Are the four faults closed? Opening live play would still need its own approval |

Part 2 includes part 1. The report has your findings and the corrections side by side: `evidence/work-order-5/REPORT.md`.

## Part 1: what to look at

`git diff 96f24e6 c875dae`

- The strip at the top comes from one function, `whoAnswers` in `src/client/app.ts`. It says LIVE only while she can answer.
- The first screen no longer waits for the server. It gives a quick answer 0.4 seconds, then shows the recorded round and adds live play later.
- `scripts/check-online.ts` looks at the public address from outside. It compares every file with the approved commit and asks for no guess.
- The site would follow a branch `online`. It doesn't exist yet and moves only with an approval. See `docs/ONLINE.md`.

## Part 2: what to look at

`git diff c875dae 671291d -- src test`

- `src/online/counter.ts`: one attempt under way for everybody, `refuse` and `lose`, and used tickets.
- `src/online/budget.ts`: how a visitor waits for a turn, and what happens if an outcome can't be told.
- `readBody` in `src/web/answers.ts`. The server on this computer uses it too.
- One older Chrome check expects new words: "She is busy right now" instead of "Too many questions at once".
- The message `stop` is gone. `refuse` records the outcome and closes play in one step.

**Your script `wo5-counter-adversarial.ts` runs against the new code as it is.** Its pauses take no time, so three of the four visitors in "shared NAT fairness" give up at once. With real pauses they wait up to 5 seconds for their turn. The test "one request at a time for everybody" shows that.

## Checks, all offline

| Command | Expected |
|---|---|
| `node --test "test/*.test.ts"` | 791 of 791 |
| `node --test test/online.test.ts` | 65 of 65 |
| `node scripts/browser-check.ts out` | 313 of 313, in one to two minutes. It starts seven Chromes at once, so run nothing else beside it |
| `node scripts/build-online.ts --list` | The same as `evidence/work-order-5/inventory.txt` |
| `git diff main --stat -- receipts src/decks` | Nothing |

## Please know

- **A late outcome still reopens live play.** If nothing at all got through, play closes after 30 seconds. If the outcome then arrives in the normal way, the record is complete and play opens again without the owner.
- **A new opening doesn't wait for an attempt from the old one.** That one stays counted in full.
- **The consent question is asked by the page only.** `docs/ONLINE.md` says so.
- **Nothing has run on Cloudflare yet.** That is step 1 in `docs/ONLINE.md`.
- The four examples, the small Tamil words and the evaluation set are still not reviewed.

Stopped here for your recheck.
