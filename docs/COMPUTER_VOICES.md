# Computer-voice check

**Closed. Stage "hear" was run on 25 December 2026, and the second stage won't be: see `COMPUTER_VOICES_RESULTS.md`.** The rest of this page is as it was before the run. The owner can't record the 16 clips for the speech test, so Windows' own voices read 16 short AI-written lines instead. Everything else works like the speech test in `SPEECH_TEST.md`.

**It can answer:** does Saaras work with our code, how long do hearing and deciding take, and are the transcripts of clear speech good enough for the listener?

**It can't answer:** how well real people are understood, above all in natural Tamil-English. So its receipts say nobody spoke, give counts, and have no pass or fail. The speech test stays unrun, with all of its own attempts.

## The approval

The owner gave it on 25 December 2026, after Dot's review:

> I approve the computer-voice check only: at most 60 attempts including retries, with an estimated local limit of ₹3 before GST across both stages.

The 16 clips last 4.8 to 8.6 seconds. Without retries the program would reserve ₹2.19, or up to ₹2.50 if every transcript were as long as she can take. **₹3 is an estimate kept on this computer, not a Sarvam billing cap.**

## What will follow from it

Written on 25 December 2026, before any clip was sent.

| Result | What it supports |
|---|---|
| Every clip transcribed with its meaning kept (see the next section), and the slowest hearing plus the slowest decision within 5 seconds | Building the microphone as an extra, described as not tested with people. Typing stays the main way to play |
| English keeps its meaning, Tamil-English doesn't | A spoken English extra at most. It would say little about real Tamil-English, because the Tamil voice may sound unnatural |
| Errors, or slower than 5 seconds | Typing only, or "finish talking, then watch her think" |

The lines were written by the same AI that drafted the deck, so a right guess on them is expected and proves little.

## How the transcripts will be judged

Also written before any clip was sent. **A transcript existing is not enough: its meaning is compared with the line that was read.** Each of the 24 transcripts is checked for the points below, in all three modes.

| Clip | What must survive |
|---|---|
| Overfitting 1 | Does **well** · on **old** questions · it has **already seen** |
| Overfitting 2 | A **new** question comes · it does **badly** |
| Precision 1 | The app **marks** some emails as spam · look **only at the marked ones** |
| Precision 2 | **Out of the marked ones** (not out of all emails) · how many **really** are spam · the **share** is what's wanted |
| Recursion 1 | A **big** problem · the code calls **itself** or its own copy · on a **smaller** problem |
| Recursion 2 | It gets **smaller each time** · when it is small enough, a **direct answer** · and there it **stops** (English says only that the answer is obvious) |
| Queue 1 | People **wait** at a ticket counter · whoever came **earlier** gets the ticket **earlier** |
| Queue 2 | New people join at the **back** · the next to leave is at the **front** |

- Each point is **kept**, **lost** or **changed**. Changed means a different relationship or the opposite, such as front for back, or out of all for out of the marked ones. It also covers a "not" that nobody said. One changed point means the transcript did not keep its meaning.
- Spelling, script and filler words don't matter. For `translate`, the English is compared with the Tamil line.
- **The transcripts are judged before looking at Prism's guesses.** Claude judges first, then the owner and Dot can check every line, since these texts are not private.
- **None of the 16 lines contains a negative sentence.** So this run can show an added "not", but not whether a spoken "not" survives. That stays untested.

## Frozen

`fixtures/computer-voices.frozen.json` holds one hash for the script and voices and one for each of the 16 sounds, committed before the first request. Live mode refuses anything else. The ledger records the same hashes before its first reservation.

## Before the live run

1. **Listen to the Tamil-English clips** in `speech-private\computer-voices\clips`. If a word is unclear to you, a mistake by Saaras on it means nothing. The lines are in `fixtures/computer-voices.json`.
2. **Check the two Indus settings** in section 2 of `SPEECH_TEST.md`, and note the date.

The clips are already made on the owner's computer. They don't need to be made again. This would make the same ones, offline, until the first one is sent:

```powershell
node scripts/speech.ts --computer-voices --make
```

This shows the plan. It should say `The script and all 16 clips are the frozen ones` and `Clips ready: 16 of 16`:

```powershell
node scripts/speech.ts --computer-voices
```

## The live run: only the owner

In a separate PowerShell window, in this folder. The key is typed hidden and is gone when the window closes.

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Sarvam key' -AsSecureString)).Password
```

```powershell
$env:APPROVED_VOICE_CHECK_BUDGET_INR = '3'
```

Put in the date you checked the settings:

```powershell
$env:SPEECH_DATA_SETTINGS_CHECKED = 'YYYY-MM-DD'
```

```powershell
node scripts/speech.ts --computer-voices --live --stage hear
```

This compares each line with what was heard, offline:

```powershell
node scripts/speech.ts --computer-voices --review
```

**The second stage is optional.** It shows whether perfect hearing would have changed her guess. In `speech-private\computer-voices\transcripts.txt`, change only misheard words on the `fixed` lines, then:

```powershell
node scripts/speech.ts --computer-voices --live --stage corrected
```

The receipts are in `receipts/computer-voices/`. The voices are Microsoft Valluvar (Tamil) and Microsoft Heera (Indian English). The sound files stay private and are for this check only, not for the demo.
