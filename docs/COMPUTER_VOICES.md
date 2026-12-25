# Computer-voice check

**Nothing has been sent.** The owner can't record the 16 clips for the speech test, so Windows' own voices read 16 short AI-written lines instead. Everything else works like the speech test in `SPEECH_TEST.md`.

**It can answer:** does Saaras work with our code, how long do hearing and deciding take, and are the transcripts of clear speech good enough for the listener?

**It can't answer:** how well real people are understood, above all in natural Tamil-English. So its receipts say nobody spoke, give counts, and have no pass or fail. The speech test stays unrun, with all of its own attempts.

## The approval needed

> I approve the computer-voice check: at most 60 attempts, retries included, and a local limit of ₹3 before GST for both stages together, using only the computer-made clips.

The 16 clips last 4.8 to 8.6 seconds. Without retries the program would reserve ₹2.19, or up to ₹2.50 if every transcript were as long as she can take. **₹3 is an estimate kept on this computer, not a Sarvam billing cap.**

## What will follow from it

Written on 25 December 2026, before any clip was sent.

| Result | What it supports |
|---|---|
| Every clip transcribed, and the slowest hearing plus the slowest decision within 5 seconds | Building the microphone as an extra, described as not tested with people. Typing stays the main way to play |
| English works, Tamil-English doesn't | A spoken English extra at most. It would say little about real Tamil-English, because the Tamil voice may sound unnatural |
| Errors, or slower than 5 seconds | Typing only, or "finish talking, then watch her think" |

The lines were written by the same AI that drafted the deck, so a right guess on them is expected and proves little.

## Before the live run

1. **Listen to the Tamil-English clips** in `speech-private\computer-voices\clips`. If a word is unclear to you, a mistake by Saaras on it means nothing. The lines are in `fixtures/computer-voices.json`.
2. **Check the two Indus settings** in section 2 of `SPEECH_TEST.md`, and note the date.

The clips are already made on the owner's computer. This makes the same ones again, offline, until the first one is sent:

```powershell
node scripts/speech.ts --computer-voices --make
```

This shows the plan and should say `Clips ready: 16 of 16`:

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
