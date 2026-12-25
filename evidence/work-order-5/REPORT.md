# Work Order 5: the online version

Built on 25 December 2026, and corrected the same day after Dot's review. **Not online, and nothing was sent to Sarvam or Cloudflare.** Every answer in these checks and pictures is pretended.

| Check | Result |
|---|---|
| Tests | 798 of 798 (726 before this work order) |
| Chrome, seven parts side by side | 313 of 313 in one run (263 before) |
| Faults planted in throwaway copies | First version: 33 of 34 noticed. Corrections: 27 of 27, three of them only after tests were added. Second correction: 27 of 27, two of them only after a test was added |
| Dot's two fault scripts against the new code | Never more than one request sent in any of their cases |
| 800 mixed runs, four visitors, messages lost, late or repeated, and restarts | Never two requests at once, and none sent while another outcome was missing |

`browser-check.json` lists all 313.

**The fault that wasn't noticed** in the first version removes one of two locks: the Worker's own check for an approval. The counter has the same check, so still nothing was sent.

## Corrected after Dot's review

**Part one, before anything goes online**

| Dot's finding | Now |
|---|---|
| The closed page said "LIVE. Sarvam Prism is guessing", also with the server down or hanging | "RECORDED DEMO ONLY. Live play is closed." No text says that lines are sent. If live play closes in the middle of a round, the strip says so |
| An error reply with `open: true` in it opened live play | Only a proper reply does |
| The first screen could wait four seconds for the server | The recorded round is there at once. Live play is offered later, if it is open |
| "This game doesn't keep your lines" and "for up to an hour" said too much | The page says what stays in the tab and how addresses are counted |
| `main` is older than this work, and every push would have gone online | The site follows its own branch `online`, which moves only to a commit the owner approved. `inventory.txt` lists its files |

**Part two, before live play could ever open**

| Dot's finding | Now |
|---|---|
| A reservation number that was used before was let through again | Refused, whatever became of the first one |
| A refused key could be recorded without closing live play | One step. Both are on record or neither is |
| After a cost that couldn't be recorded, others could still send for up to 30 seconds | One request at a time for everybody. The next one goes out only when the last outcome is on record. If the outcome can't be recorded the normal way, live play closes at once, with the known cost on record |
| A request of 1 MB was read to its end before it was refused | Reading stops at 8,000 bytes |

**After Dot's second review**

Part one passed at `c875dae`. In part two, Dot found that two faults together still broke the rule. Two visitors draw the same random number, and the reservation of the second one gets lost. Giving it up cleared the reservation of the first one, and a third visitor's request went out too early. Now:

- The counter gives out the numbers, and each one once, also after a restart. Whoever gives one up can only mean their own. Nothing is drawn at random any more.
- An outcome that doesn't fit the record closes live play, and the highest amount known counts. Both happen in one step.
- The 800 mixed runs are a test. On the code Dot reviewed, it fails in the sixth run with two requests at once.

It costs one more short message to the counter for each request.

The first full Chrome run after this correction had two timing failures, in the speech part and in the tutorial, while other commands ran beside it. One check counted a late tab icon as a question and is now exact. The repeat, with nothing beside it, passed in full.

Found on the way: while closed, the server answered 503 instead of 404 to addresses that don't exist. Fixed.

**What it costs:** players now wait for each other. A visitor waits up to 5 seconds for a turn and then hears that she is busy. And a connection that fails several times in a row closes live play for everybody until the owner has looked.

## What was checked

| Question | How |
|---|---|
| Can many visitors at once pass the limit? | 50 at once with attempts for 10, and 50 at once with money for 10. Never more than 10 went out |
| And with messages that get lost, arrive late or arrive twice? | Each case on its own. Every attempt counted once, and never less than it may have cost |
| Does it stay closed after a refused key, a cost above its reservation or a lost outcome? | Yes, for every visitor and after a restart, until a new opening. The totals stay |
| What if a visitor leaves while she is thinking? | The host is told to finish, so the outcome is still recorded |
| Is Sarvam's request the same as on this computer? | Byte for byte |
| Is anything a visitor types kept? | No line, key or address in what is stored, reported or returned |
| Can somebody type before agreeing? | No. Saying no plays the recorded round and sends nothing |
| Does the page work if the server is down or hangs? | Yes, with the recorded round. It waits four seconds at most |

## Pictures

| File | Shows |
|---|---|
| `phone-closed-demo.png`, `desktop-closed-demo.png` | The first screen as it would go online first, with live play closed |
| `phone-consent.png`, `desktop-consent.png` | The question before the first line |
| `mocked-online-limit-reached.png` | The limit is reached in the middle of a round |
| `mocked-online-server-down.png` | The server is down, and the recorded round still plays |

## What this doesn't show

- **How it behaves on Cloudflare.** The Worker and the counter are the real code, but the host around them is a stand-in of about 90 lines, `scripts/pretend-host.ts`. The first real run is step 1 in `docs/ONLINE.md`.
- Whether 20 requests a minute are enough for a class behind one address, and how long players wait for each other with real replies.
- Anything about how well she guesses, or whether people learn from it.
