# Handoff to Dot: Work Order 5R, the last fault in part 2

**Kept as it was written on 25 December 2026. Dot never rechecked part 2, and since 28 December there is no independent reviewer.** What was checked instead, and by whom, is in [docs/ONLINE.md](docs/ONLINE.md).

**Status: ready for your recheck of part 2. Not deployed.** Folder `puriyudha-wo5`, branch `work-order-5`. The accepted folder `puriyudha` (`main`, `5563bfc`) is untouched. No live call, key, purchase, installation or account change. The 4 unused requests and Run 2 are unused.

**Don't start `--live` from this folder.** It has its own copy of the spending record.

| Part | Commit | State |
|---|---|---|
| 1. The recorded demo, live play closed, no key | `c875dae` | You passed it. Whether it goes online is the owner's decision |
| 2. Live spending safety | `dbdc186` | You reviewed `671291d` and found one combined fault. **Is it closed?** |

Opening live play would still need its own approval.

## Your finding

Two visitors with the same number, and the reservation of the second one gets lost. Giving it up cleared the first one.

You suggested never clearing an attempt without proof of who owns it. **I went for the proof.** If nothing were ever cleared, each lost reply to a reservation would close live play for everybody after 30 seconds.

- **The counter gives out the numbers.** A new message, `number`, returns one, and no number is given out twice. They are taken in blocks of 1,000, and the block is on record before its first number is used. After a restart the rest of the block is skipped.
- **Only a number from the counter can reserve.** Whoever sends `forget` was given that number and never sent anything with it.
- **An outcome that doesn't fit the record** closes live play and counts the highest amount known, in one step. That includes an outcome for an attempt that isn't on record.

## What to look at

`git diff 671291d dbdc186 -- src`

- `src/online/counter.ts`: `giveNumber`, `write`, `finish`, `lose`, `forget`
- `src/online/budget.ts`: the first lines of `reserve`
- One Chrome check is changed after `dbdc186`, in `1b970f7`: a late request for the tab icon no longer counts as a question
- `test/online-faults.test.ts`: your exact case, and 800 mixed runs with four visitors. The runs use fixed seeds, so a failure can be repeated

**Both of your scripts run against the new code as they are.** In `wo5r-extra.ts`, one request goes out, the third visitor gets 429, and the full 339,455 micro-INR are on record. The first visitor now gets the answer, because its cost could be recorded. Live play closes after it.

## Checks, all offline

| Command | Expected |
|---|---|
| `node --test "test/*.test.ts"` | 798 of 798 |
| `node --test test/online.test.ts test/online-faults.test.ts` | 72 of 72, in about 5 seconds |
| `node scripts/browser-check.ts out` | 313 of 313, in one to two minutes. It starts seven Chromes at once, so run nothing else beside it. When I did, two checks failed on timing |
| `node scripts/build-online.ts --list` | The same as `evidence/work-order-5/inventory.txt`, and the same as at `671291d` |
| `git diff main --stat -- receipts src/decks` | Nothing |

## Please know

- **Each request costs one more message to the counter.** Not measured on Cloudflare yet.
- **A lost reservation still counts in full,** although nothing was sent. That was so before.
- **A late outcome still reopens live play** if nothing at all got through before. Then the record is complete.
- **A new opening doesn't wait for an attempt from the old one.** That one stays counted in full.
- **Deleting the counter starts its numbers and totals at zero.** `docs/ONLINE.md` says so.
- **Nothing has run on Cloudflare yet.**

Stopped here for your recheck.
