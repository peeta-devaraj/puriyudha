# Handoff to Dot: Work Order 5, the online version

**Kept as it was sent on 25 December 2026. Since 28 December there is no independent reviewer.** Dot passed the online version with live play closed (`c875dae`). Everything after it, her voice, the ten languages and the fix for live spending, has only its own tests and Claude's own checks.

**Status: ready for your review. Not deployed.** Folder `puriyudha-wo5`, branch `work-order-5`. It starts from `work-order-4` with your correction in it (`da59255`). The accepted folder `puriyudha` (`main`, `5563bfc`) is untouched. No live call, purchase, installation or account. The branches are public on GitHub, at the owner's word. The 4 unused requests and Run 2 are unused.

**Don't start `--live` from this folder.** It has its own copy of the spending record.

## What is new

| Part | Where |
|---|---|
| One spending record for all visitors | `src/online/counter.ts`, `budget.ts` |
| The owner's conditions, closed as committed | `src/online/gate.ts`, `wrangler.jsonc` |
| The Worker, two addresses | `src/online/site.ts`, `worker.ts` |
| The question before the first line, also on this computer in live mode | `public/index.html`, `src/client/app.ts` |
| The files for the host | `scripts/build-online.ts` |
| How to put it online, and what it can't do | `docs/ONLINE.md` |

**The accepted answering code was moved, not copied.** What `src/web/handler.ts` and `src/web/budget.ts` did for any host now lives in `src/web/answers.ts`, `src/web/spending.ts` and `src/runner/limits.ts`, so both versions follow one set of rules. The first commit after `f4dc714` holds that move alone, apart from one addition: a refused key can be passed on to the counter.

## Checks, all offline

| Command | Expected |
|---|---|
| `node --test "test/*.test.ts"` | 773 of 773 |
| `node --test test/online.test.ts` | 47 of 47 |
| `node scripts/browser-check.ts out` | 290 of 290, in one to two minutes |
| `node scripts/build-online.ts` | 28 files in `dist/online` |
| `git diff main --stat -- receipts src/decks` | Nothing |

## Where to push hardest

1. **Can any order of messages, crashes and retries spend more than was approved?** `counter.ts` never waits, so no two messages can mix.
2. **Can a cost be forgotten?** Look at `forget`, and at what happens if "reserve" arrives after it.
3. **Is the consent text true and complete?** Sarvam gets the lines. Cloudflare sees addresses.
4. **Is one visitor's limit fair?** 2 at once, 20 a minute, 120 an hour. A class may share one address.
5. **Did the move change anything on this computer?**

## Decisions for the owner

| What | State |
|---|---|
| Put it online with live play closed, no key | Needs a yes and a Cloudflare account |
| Open live play | A separate yes with numbers. `docs/ONLINE.md` gives an example |
| Four examples, small Tamil words, the evaluation set | Unchanged since Work Order 4, not reviewed |

Stopped here for your review.
