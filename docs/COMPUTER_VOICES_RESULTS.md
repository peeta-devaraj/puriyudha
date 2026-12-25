# Computer-voice check: results

Run by the owner on 25 December 2026 at 12:17 IST, stage "hear" only, from commit `a6014be` with no uncommitted changes. **Nobody spoke these lines. This says nothing about how well people are understood,** and it isn't a pass for the speech test.

**In short:** the connection works, it is fast and cheap, and clear computer-read English kept its meaning in all 8 transcripts. Tamil-English kept it in 7 of 8 in each mode. By the rule written before the run, that supports **a spoken English extra at most**, with typing as the main way to play.

## Closed on 25 December 2026

Dot checked the transcripts, the receipt and all 50 ledger entries, and found the frozen script and clip hashes unchanged. The owner closed the experiment.

- **The strict meaning score stands.** Dot notes that in the "ticket" clip the core idea, first in first out, was not lost.
- **The second stage and Prism Run 2 won't be run.** They would add little.
- The ₹1.93 includes a safety margin of 25 percent. At list prices alone it is about ₹1.55. The real bill is still unchecked.
- The result allows an optional, experimental English microphone. It is not a claim about how well people are heard.

## Did it work?

| | |
|---|---|
| Requests | 36 of 36 answered: 24 to Saaras, 12 to Prism. No errors, no retries |
| Script and clips | Exactly the frozen ones |
| Local limits | 36 of 60 attempts and an estimated ₹1.93 of ₹3 |

## Meaning

Judged by Claude (AI) against the checks in `COMPUTER_VOICES.md`, and committed (`73d1ba0`) before the guesses were opened. Point by point: `evidence/computer-voice-check/meaning.json`.

| Mode | Transcripts with every point kept | Points kept | Lost | Changed |
|---|---|---|---|---|
| English, `transcribe` | 8 of 8 | 19 of 19 | 0 | 0 |
| Tamil-English, `codemix` | 7 of 8 | 18 of 20 | 2 | 0 |
| Tamil-English, `translate` | 7 of 8 | 18 of 20 | 0 | 2 |

- **Both misses are the same clip,** `queue.ta-en.1`. "Ticket" became "thick" in one mode and "rickshaw" in the other, twice each. Who goes first stayed right.
- **Technical relationships held everywhere else:** already seen and new, only the marked ones, itself and smaller, back and front.
- **Negation is untested.** No line contained a "not". None was added in any transcript.
- The computer voice may have said "ticket" unclearly. Nobody has checked that by ear yet.

## What Prism guessed

The right card came first in 12 of 12. Nine passed the 0.80 needed to lock.

| Card | Mode | First | Second | Locked |
|---|---|---|---|---|
| overfitting | Tamil-English, `codemix` | overfitting 0.943 | data_leakage 0.012 | Yes |
| overfitting | Tamil-English, `translate` | overfitting 0.939 | data_leakage 0.011 | Yes |
| overfitting | English, `transcribe` | overfitting 0.927 | data_leakage 0.030 | Yes |
| precision | Tamil-English, `codemix` | precision 0.766 | recall 0.182 | No |
| precision | Tamil-English, `translate` | precision 0.748 | recall 0.210 | No |
| precision | English, `transcribe` | precision 0.731 | recall 0.232 | No |
| recursion | Tamil-English, `codemix` | recursion 0.954 | not_enough_yet 0.004 | Yes |
| recursion | Tamil-English, `translate` | recursion 0.940 | not_enough_yet 0.005 | Yes |
| recursion | English, `transcribe` | recursion 0.944 | not_enough_yet 0.005 | Yes |
| queue | Tamil-English, `codemix` | queue 0.937 | stack 0.018 | Yes |
| queue | Tamil-English, `translate` | queue 0.939 | stack 0.017 | Yes |
| queue | English, `transcribe` | queue 0.967 | linked_list 0.006 | Yes |

- **Precision never locked.** Recall took about a fifth of the probability each time, although all six transcripts kept their meaning. That is Prism's doubt, not a hearing mistake.
- **Queue still got about 0.94 in both modes where "ticket" was misheard.** So a right guess doesn't show that the words were heard right.
- Claude wrote the lines and drafted the deck, so 12 of 12 was expected and proves little.

## Speed

| | Middle | Slowest |
|---|---|---|
| Hearing one clip (24) | 275.5 ms | 590 ms |
| Deciding (12) | 79 ms | 125 ms |

The slowest of each together is 0.72 seconds, against a limit of 5. All in order sent, in ms:

- Hearing: 582, 590, 185, 272, 252, 251, 249, 279, 327, 222, 308, 236, 522, 414, 212, 257, 272, 317, 442, 184, 312, 242, 309, 414
- Deciding: 125, 92, 78, 84, 82, 77, 83, 78, 76, 76, 79, 79

This counts from sending to the answer. It leaves out talking time, recording, and the program's own pauses between requests. It is one run on one connection.

## Cost

| | Estimate before GST |
|---|---|
| Hearing 177 seconds of sound | ₹1.909 |
| 12 decisions | ₹0.024 |
| **Total** | **₹1.933** |

Worked out on this computer from list prices and the token counts Prism returned. **It is not Sarvam's bill.** Only the usage page in Indus shows that.

## What follows, by the rule written beforehand

| Rule | Met? |
|---|---|
| Every clip keeps its meaning, within 5 seconds: build the microphone as an extra | **No.** Fast enough, but one Tamil-English clip lost its meaning in both modes |
| English keeps its meaning, Tamil-English doesn't: a spoken English extra at most | **Yes** |
| Errors, or slower than 5 seconds: typing only | No |

If a microphone is built, the learner should see what was heard and be able to fix it before she guesses.

## Limits

- Two computer voices, one per language, in clean sound. No accents, noise, hesitation or real microphone.
- The Tamil lines are written sentences with English terms, not natural mixed speech.
- Four concepts, two clips each, one run. The counts are far too small for a rate.
- One judge for meaning, an AI that also wrote the lines. Dot has since checked the transcripts and called the strict score fair.

## Checking it

The transcripts are only on the owner's computer. This shows each beside the line that was read, offline:

```powershell
node scripts/speech.ts --computer-voices --review
```

Receipt: `receipts/computer-voices/speech-hear-20261225121732785.json`

## Not used

The second stage, 24 attempts and an estimated ₹1.07. Claude recommends skipping it: it would show whether perfect hearing changes the guess, and every first guess was already right. The human speech test (60 attempts, ₹5) and Prism Run 2 are untouched.
