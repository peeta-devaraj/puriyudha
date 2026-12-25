# Handoff to Dot: Work Order 1, offline belief core and test runner

> **Partly out of date.** This describes commit `b4f41ff`. Work Order 1R changed the test counts, the wording of the rupee limit, what "complete" means and what the explanations file needs. See `DOT_CORRECTION_1R.md`. The ₹10 "hard limit" below is an estimated local limit, not a billing guarantee.

**Code to verify:** commit `b4f41ff57da27276e4c6a0b6da007c5d681b0d8a` on local branch `main`. This file is the only change after it. There is no remote and nothing was pushed.

**Claim:** every acceptance test in Work Order 1 has at least one passing offline test. No request has ever been sent to Sarvam, and no key was read.

**Not claimed:** anything about how well Prism works. That needs Run 1, which only the owner runs.

## Rules while verifying

- Stay offline. Do not set `SARVAM_API_KEY`.
- Do not run `scripts/spike.ts` with `--live`. To test live mode, call `main()` with a fake fetch, as `test/live-gate.test.ts` does.
- Do not write the owner's explanations or approve cards.

## 1. Fresh copy

From the folder that holds `puriyudha`:

```powershell
node --version
```

```powershell
git clone --no-hardlinks puriyudha "$env:TEMP\puriyudha-dot"
```

```powershell
Set-Location "$env:TEMP\puriyudha-dot"
```

Expect Node 24 or newer, and no install step.

## 2. Tests

```powershell
node --test "test/*.test.ts"
```

Expect **284 tests, 284 passed, 0 failed, 0 skipped**, in about 10 seconds. The suite replaces `fetch`, socket connections and DNS lookup with functions that throw, so a real request would fail a test.

| File | Tests | Covers |
|---|---|---|
| `blind.test.ts` | 11 | 12 secrets give one identical request, deck order, no private fields, dropped lines, size limits |
| `response.test.ts` | 34 | Every rejection in the work order, rounded values, `confidence` never used |
| `belief.test.ts` | 12 | Entropy, lock at exactly 0.80, never on `not_enough_yet`, observed change, one outcome each |
| `baseline.test.ts` | 8 | Same text and descriptions as Prism, reproducible, zeros and ties not correct |
| `guard.test.ts` | 58 | 41 phrases that must match and 15 that must not, in English, Tamil and Tanglish |
| `deck.test.ts` | 6 | Card shape, description length and names, the 22-slot template |
| `transport.test.ts` | 26 | What is retried and what never is, timeouts, no key or text in errors |
| `ledger.test.ts` | 27 | Attempts 61 and 121, rupee limit, damage, lock, which run may start |
| `live-gate.test.ts` | 49 | 40 single broken conditions, each with zero fetches, and the run 2 rules |
| `run.test.ts` | 14 | Dry run, full fake run of 47, errors against abstentions, undecided marks, privacy |
| `stopping.test.ts` | 14 | Failed smoke call, stop statuses, seat budget, three errors in a row |
| `money.test.ts` | 7 | Limits during whole runs, and a process killed while waiting for a reply |
| `score.test.ts` | 18 | Each pass mark on both sides of its line |

I also planted 58 deliberate bugs in throwaway copies, one at a time. The first pass caught 57. The one it missed, a loose sum tolerance, now has a test that catches it.

## 3. Dry run

```powershell
node scripts/spike.ts
```

Expect 47 and 94 planned requests, 60 and 120 attempts, a ₹10.00 hard limit, 120 of 120 attempts left, 0 of 12 descriptions approved, and this settings fingerprint:

```
31f0ba7a0c7a9c866e329f71c166e4edc95399631a0d6dce4da3b78e85f9142c
```

Afterwards `git status --short` should print nothing.

## 4. Worth attacking by hand

1. **The secret.** Follow a card from `src/runner/plan.ts` to the request body. Only `lines` and `candidates` go into `buildBeliefRequest`.
2. **The only way out.** `git grep -n "globalThis.fetch" -- src scripts` should show one line, in `scripts/spike.ts`, inside `if (import.meta.main)`.
3. **The gate.** Read `checkLive` in `src/runner/gate.ts` and `runProblems` in `src/runner/ledger.ts`. Look for a path to `executeRun` that skips either.
4. **The guard.** Try your own phrases in `findForbidden`, above all Tamil ones.
5. **Rejected replies.** Send a reply that looks like an abstention but breaks a rule. It must be counted under `errors_by_kind`, never under `genuine_abstentions`.

## 5. Where the work order was open, and what I chose

| Point | Choice |
|---|---|
| Files beyond the list | `src/core/deck.ts`, five more files in `src/runner/`, two test helpers, `.gitattributes`. Otherwise `spike.ts` would be one very long file |
| `Retry-After` above 5 s | Still one retry, after the normal 0.5 to 1.5 s |
| Broken connection | Not retried. Only 503 and 429 are |
| When a run is "complete" | It reached the end, even if some requests ended in errors. So errors do not buy a second go with the same settings |
| Top option | The highest raw probability, not the reply's `choice` field. They can differ only within the allowed 0.0001 |
| Exact ties | Never credited to a concept. `not_enough_yet` wins a tie |
| Mark 5 | Uses all 47 requests, smoke call included |
| Undecided marks | A missing result makes a mark "not decided" even if it would already have failed. The idea as a whole is "failed" if any decided mark failed |
| English-only comparison | Reported for the 6 clear entries, and for those plus the 6 pairs |
| Vague entries | An extra `group` label. The language starts as `en`, and the owner changes it if needed |
| Baseline | Character groups inside words, with a space at each edge |
| Extra refusals | A ledger that vanished while receipts remain, a key with spaces, a change note that repeats the key or an explanation |

## 6. Limitations

- **The reply shape is untested against Sarvam.** It follows the work order. If the real one differs, the smoke call is rejected and the run stops after that one request. The `x-request-id` header name is a guess, and a wrong guess only means the id is recorded as unknown.
- **Types are stripped, not checked.** Node runs the TypeScript without a type checker, and adding one would be a dependency.
- **The 12 descriptions, forbidden words, key points and Tamil spellings are drafts written by AI.** The owner has to approve the descriptions. Source links are Wikipedia pages I expect to exist. I did not open them.
- **The likely cost is a guess.** It uses the very short template and one token for every 3 bytes, so it is below the ₹0.19 in file 04.
- **The ledger belongs to one folder.** A second copy starts from zero, and restoring an older ledger file from Git is not noticed. Do both runs in the original folder.
- **The guard has gaps.** It misses misspellings, look-alike letters from other alphabets, "memorize" when the card says "memorise", a name split across two lines, and everyday Tamil words for a concept, such as "varisai" for queue. No filtering in this test depends on it. It only stops an entry that says its own card's name.
- **A killed run leaves `receipts/run.lock` behind on purpose.** The owner deletes it after checking that nothing is running.

## 7. Before Run 1, owner only

1. Dot's result on the commit above.
2. Read the 12 descriptions, fix any, and set `description_approved` to `true` on each.
3. Copy the template to `fixtures/owner-explanations.json` and fill in all 22 entries, with their true `provenance`.
4. Check the two data settings in Indus and the credit balance.
5. Give a separate yes for Run 1.

Work stopped here. No UI, speech, server, deployment or later gate was started.
