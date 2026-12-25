# Work Order 5: the online version

Built on 25 December 2026. **Not online, and nothing was sent to Sarvam or Cloudflare.** Every answer in these checks and pictures is pretended.

| Check | Result |
|---|---|
| Tests | 773 of 773 (726 before, 47 new) |
| Chrome, seven parts side by side | 290 of 290 (263 before, 27 new) |
| Faults planted in throwaway copies | 33 of 34 noticed |

`browser-check.json` lists all 290.

**The fault that wasn't noticed** removes one of two locks: the Worker's own check for an approval. The counter has the same check, so still nothing was sent.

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
| `phone-consent.png`, `desktop-consent.png` | The question before the first line |
| `mocked-online-limit-reached.png` | The limit is reached in the middle of a round |
| `mocked-online-server-down.png` | The server is down, and the recorded round still plays |

## What this doesn't show

- **How it behaves on Cloudflare.** The Worker and the counter are the real code, but the host around them is a stand-in of about 90 lines, `scripts/pretend-host.ts`. The first real run is step 1 in `docs/ONLINE.md`.
- Whether 120 requests an hour is right for a class behind one address.
- Anything about how well she guesses, or whether people learn from it.
