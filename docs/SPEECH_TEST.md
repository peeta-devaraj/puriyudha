# Speech test: what to record and what to approve

**On hold: the owner can't record clips for now.** A separate check with computer voices is in `COMPUTER_VOICES.md`. It doesn't replace this test or use up its attempts.

**Nothing has been sent. The runner has only been tested against a pretend Sarvam.** It follows section 1b of `Preparation/04_EVALUATION_AND_RISKS.md`.

**The question:** does speech survive the trip into text well enough to be worth building?

## 1. The approval needed

> I approve the speech test: at most 60 attempts, retries included, and a local limit of ₹5 before GST for both stages together, using only recordings of my own voice.

| | Requests |
|---|---|
| Tamil-English clips to Saaras `codemix` | 8 |
| The same clips, byte for byte, to Saaras `translate` | 8 |
| English clips to Saaras `transcribe` | 8 |
| Transcripts as heard, to Prism | 12 |
| Corrected transcripts to Prism, only the changed ones | up to 12 |
| **Total** | **up to 48** |

With sixteen 12-second clips and no retries, the program would reserve ₹3.22, or up to ₹3.53 if every transcript were as long as she can take. **₹5 is an estimate kept on this computer, not a Sarvam billing cap.** Saaras doesn't report what it charged, so each clip stays counted at its full reserved price.

## 2. Before any recording is sent

By default Sarvam keeps data until an owner sets a period, and changing it later doesn't affect what is already stored. In Indus, set and check:

| Setting | Where | Set to |
|---|---|---|
| Retention for Model APIs | Settings, Workspace, Data policy, Product overrides | No retention (0 days) |
| Model training | Settings, Organisation, General | Off |

The runner asks for the date you checked these. It can't check them itself.

## 3. Record 16 short clips

**Four concepts, each explained in Tamil-English and in English, two clips each.** Aim for 8 to 10 seconds. Over 12 seconds is refused.

| Concept | Never say |
|---|---|
| Overfitting | overfitting, memorise, training, fit |
| Precision | precision, positive, false alarm, correct |
| Recursion | recursion, itself, base case, function |
| Queue | queue, line, FIFO, first |

1. Use your normal microphone in a quiet room, with only your own voice. No names or personal details.
2. Explain it the way you would to a friend. **Use your own words if you can.** Notes are fine, but reading out AI-written text makes the whole test AI-assisted.
3. Clip 1 starts the explanation and clip 2 finishes it. Stop between thoughts, not in the middle of a word.
4. Say the same ideas in both languages, but don't translate word for word.
5. **Listen to all 16 before the live run.** The first request locks them (see section 4).
6. Don't keep re-recording until it sounds perfect. Redo a clip only if you said a forbidden word or something went wrong.

Windows Sound Recorder is fine. Any format works. Create the folder:

```powershell
New-Item -ItemType Directory -Force speech-private\recordings
```

Save the recordings there with exactly these names, keeping their own ending (`.m4a`, `.wav` and so on):

| Tamil-English | English |
|---|---|
| `overfitting.ta-en.1`, `overfitting.ta-en.2` | `overfitting.en.1`, `overfitting.en.2` |
| `precision.ta-en.1`, `precision.ta-en.2` | `precision.en.1`, `precision.en.2` |
| `recursion.ta-en.1`, `recursion.ta-en.2` | `recursion.en.1`, `recursion.en.2` |
| `queue.ta-en.1`, `queue.ta-en.2` | `queue.en.1`, `queue.en.2` |

`speech-private/` is ignored by Git. Your recordings, transcripts and corrections never go into a commit.

Then convert them. This is offline, and drops titles, dates and program names:

```powershell
node scripts/speech.ts --convert
```

And check the plan. It should say `Clips ready: 16 of 16`:

```powershell
node scripts/speech.ts
```

## 4. After approval: only you run this

Use a separate PowerShell window in this folder. The key is typed hidden and is gone when the window closes.

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Sarvam key' -AsSecureString)).Password
```

```powershell
$env:APPROVED_SPEECH_BUDGET_INR = '5'
```

`human-authored` if every word was your own, otherwise `ai-assisted-development`:

```powershell
$env:SPEECH_WORDS = 'human-authored'
```

The date you checked the settings in step 2:

```powershell
$env:SPEECH_DATA_SETTINGS_CHECKED = 'YYYY-MM-DD'
```

**The first request locks the test.** After it, the program refuses to go on if any recording, a setting, the deck's words or `SPEECH_WORDS` changed, and it names the changed recordings. Approving the key points changes nothing here.

**Stage 1: hear and decide.**

```powershell
node scripts/speech.ts --live --stage hear
```

If a clip fails, running it again with the same recordings sends only what is missing. Every attempt still counts toward the 60.

**Correct the transcripts.** Open `speech-private\transcripts.txt` and change only the lines that start with `fixed`. Fix what was misheard. Don't improve what you said. Then look at both versions, offline:

```powershell
node scripts/speech.ts --review
```

**Stage 2: only the corrected ones go to Prism again.**

```powershell
node scripts/speech.ts --live --stage corrected
```

Close the window afterwards. The receipts in `receipts/speech-*.json` hold counts, probabilities, times and fingerprints of the sound, and no words.

## 5. How it is judged

**Pass: the right concept ranked first in at least 3 of 4 in English, and in at least 3 of 4 in the better Tamil-English mode,** on the transcripts as heard. Corrections are reported, but can't turn a fail into a pass.

**A transcript that is too long for her is a miss.** She can take five lines of 200 characters per take. Beyond that nothing is sent and nothing is shortened: the receipt says `too_long`, the whole text stays in your private file, and the run goes on.

Time to hear, time to decide, how many clips needed correcting, and whether that changed her top guess are reported separately.

| Result | What happens next, from the plan |
|---|---|
| Only Tamil-English fails | Spoken English and typed Tamil-English, labelled honestly |
| Both fail | One fix, within what is left of the 60 attempts |
| Hearing plus deciding takes over 5 seconds | "Finish talking, then watch her think" |

Four concepts and one speaker can stop a bad idea. They can't show how well speech works in general.

## 6. What Sarvam receives

- **To Saaras:** the sound, the model, the mode and the language. Every clip is called `clip.wav`. No key terms, hints, concept names or file details.
- **To Prism:** the transcript lines and the same 12 descriptions as Run 1.
- If a translation uses a concept's name that you never said, it is replaced with `[term]` for any card in the deck. If you say a forbidden word yourself, that clip is not passed on, and the receipt counts it.
