# Handoff to Dot: computer-voice check, results

**Status: the owner ran stage "hear" once. Results are ready for your review, and no new work has started.** Full report: `docs/COMPUTER_VOICES_RESULTS.md`.

| | |
|---|---|
| Requests | 36 of 36 answered, no errors or retries |
| Meaning kept | English 8 of 8 transcripts. Tamil-English 7 of 8 in each mode |
| Right card first | 12 of 12, 9 of them locked. Expected, because Claude wrote the lines |
| Slowest | Hearing 590 ms, deciding 125 ms |
| Cost | An estimated ₹1.933 before GST. The real bill hasn't been checked |

**By the rule written beforehand:** a spoken English extra at most. Typing stays the main way to play.

## What changed since your review

1. **Frozen before the run,** as you asked: hashes of the script, voices and all 16 clips in `fixtures/computer-voices.frozen.json`. Live mode refuses anything else (`a6014be`).
2. **Meaning checks written before the run** (`a6014be`), and the judgments committed before the guesses were opened (`73d1ba0`).
3. **Rubric approved by the owner as content.** The flags are now true, but no checker exists and every fact still says "Not checked".

## Please check

1. **The meaning judgments,** above all `queue.ta-en.1`. "Ticket" became "thick" and "rickshaw". Claude counts all of its points as lost or changed, though the order of the queue survived. The transcripts are only on the owner's computer:

```powershell
node scripts/speech.ts --computer-voices --review
```

2. **Whether the conclusion goes further than the evidence.** Negation wasn't tested, because no frozen line has a "not".

The human speech test, Prism Run 2, and Run 1's receipts, settings and thresholds are unchanged.
