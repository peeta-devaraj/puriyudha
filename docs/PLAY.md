# Playing the game

## Offline, any time

```powershell
npm start
```

Open http://127.0.0.1:4180. A small stand-in on this computer answers, under a red TEST DATA banner. It looks for a few words and knows nothing. No key is read and nothing leaves the computer. The microphone button works too, but the "transcript" is always the same test sentence, because nobody is listening.

## One round

1. She draws a card at random. Only the page knows which one.
2. You describe it without the three forbidden words, in English, Tamil or both. Five lines at most.
3. After each line she shows how likely each of the 12 concepts is, plus "not enough yet". From 80% she names one.
4. A guess is never the end. Your next line can change it, and only you finish the round.
5. The look back shows which line moved her most, and lists the facts of the card as "Not checked".

**Recognising the topic and getting the facts right are two different things.** She can guess the card from a description that is wrong. Nothing in this version checks facts.

## Speaking, in English only

The microphone is optional and experimental. It records for up to 12 seconds, shows that it is recording, and can be cancelled at any point. Then the words appear in a box. She gets them only after you have read them, changed them if needed, and pressed **Yes, tell her this**.

Wait a moment after your last word before you press Stop, because the last tenth of a second can get lost.

No person's voice has been tested with it. The computer-voice check used 16 made-up clips, in quiet conditions, with no "not" in any sentence. So read the words before you send them, above all for a missing "not".

## Live, only after a new approval

**This has never been run.** Every test used a pretend Sarvam. It needs its own approval, and nothing approved earlier covers it.

It starts only if all of these hold. If one is missing, it stops and says which. It never switches to test data by itself.

| Condition | Why |
|---|---|
| `--live` on the command line | Never live by accident |
| `SARVAM_API_KEY` | Held in memory by the server, sent only to Sarvam |
| `APPROVED_PLAY_BUDGET_INR`, above 0 and at most 10 | Its own approval, separate from the tests |
| `PLAY_DATA_SETTINGS_CHECKED`, a past date | You looked at what Sarvam keeps |
| All 12 descriptions approved | As in Run 1 |
| An intact spending record with something left | Below |

Limits, shared by everybody who plays and every restart in this folder:

| Limit | Value |
|---|---|
| Attempts, retries and clips included | 300 in total, 30 a minute |
| One player | 20 questions a minute, 2 at once |
| Estimated spending | What you approved, before GST |

**What it would cost, by estimate:** a typed line in Run 1 used at most 435 tokens, about ₹0.002. All 300 attempts would be under ₹1. Before each line is sent, ₹0.01 to ₹0.04 is set aside, and most of it is released when the answer arrives. A 12-second clip counts as ₹0.12, so 80 clips would use up ₹10. **For typing only, approving ₹2 is plenty.**

The limit is worked out on this computer. It is not a Sarvam billing cap.

The commands, for after the approval. The key is typed blind and is not saved:

```powershell
cd "C:\Users\peeta\Desktop\Sarvam Year-End Hackathon 2026\puriyudha"
```

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new("", (Read-Host "Sarvam key" -AsSecureString)).Password
```

```powershell
$env:APPROVED_PLAY_BUDGET_INR = "2"
```

Put in the date on which you checked the data settings:

```powershell
$env:PLAY_DATA_SETTINGS_CHECKED = "YYYY-MM-DD"
```

```powershell
node scripts/serve.ts --live
```

Add `--microphone` to offer speech as well. When you are done, press Ctrl+C and remove the key:

```powershell
Remove-Item Env:SARVAM_API_KEY
```

## The spending record

`receipts/play/play-ledger.jsonl` gets a line before each attempt and another with what it really used. It holds times and amounts, never a line you typed, a transcript or the key. Each entry is chained to the one before it, so a changed, cut or missing record keeps live play closed.

If the server is killed at the wrong moment, `receipts/play/ledger.lock` can stay behind. Check that no server is running, then delete it.

Live play also closes itself, until the next start, when Sarvam refuses the key or reports no credit. If a reply ever costs more than was set aside for it, play stays closed until you have looked at the record.

## Only on this computer

The server answers to this computer alone, and only to its own page. It is not ready to be put on the internet: it can tell players apart only by address, and the spending record is a file in this folder. A public version needs its own design and its own approval.
