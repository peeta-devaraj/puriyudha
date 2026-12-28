# Playing the game

## Offline, any time

```powershell
npm start
```

Open http://127.0.0.1:4180. A small stand-in on this computer answers, under a red TEST DATA banner. It looks for a few words and knows nothing. No key is read and nothing leaves the computer. The microphone button works too, but the "transcript" is always the same test sentence, because nobody is listening.

## One round

**See her change her mind** plays the recorded round first, one press at a time. You choose the line that tells the two ideas apart. If you choose the other one, you see what it does to her: she gets surer of the wrong idea. Then you try again. Everything she says there is a saved Prism reply, and the banner says so throughout. The answer to the wrong choice was asked for later, on 28 December 2026, because a player wanted to see it. The page gives that date, and [fixtures/other-line.json](../fixtures/other-line.json) holds the reply.

1. **Read.** Take a random card, or choose one from the steps. She covers her eyes. "Remind me what it means" shows the three approved points, and they go away when you start.
2. **Explain** without the three forbidden words, in English, Tamil or both. Five lines at most. Each idea is a lamp, and its flame and name grow with her belief. From 80% she names one.
3. **Discover the mix-up.** When she has another idea in mind, the page asks what is true of yours and not of that one. Four pairs also have a small example to try. A guess is never the end, and only you finish the round.
4. **Look back.** The wall says what she could tell. Below, you go through the three points: "I explained it", "I missed it" or "I'm not sure". "I explained it" needs one of your lines beside it. Whether the line supports the point is your call, and the page says so.
5. **Explain it again.** The card shows only what you missed or were unsure of. Afterwards both tries stand side by side.

Your marks stay on the steps until you close the page. They are not saved or sent.

**Recognising the topic and getting the facts right are two different things.** She can guess the card from a description that is wrong. The marks are your own, and nothing in this version checks facts.

| What moves | What it comes from |
|---|---|
| How far she sways | How spread out her numbers are |
| Which ideas she glances at | Every idea with at least 10%, weakest first, at most three |
| How far she turns, how bright the light is | How strongly she believes it |
| Nodding, or shaking her head first | She names an idea, or names a different one than before |

None of it depends on whether she is right. The pause before each answer in the recorded round is only pacing. With reduced motion she stays still, and the words say it all.

## Speaking, in English only

The microphone is optional and experimental. It records for up to 12 seconds, shows that it is recording, and can be cancelled at any point. Then the words appear in a box. She gets them only after you have read them, changed them if needed, and pressed **Yes, tell her this**.

Wait a moment after your last word before you press Stop, because the last tenth of a second can get lost.

No person's voice has been tested with it. The computer-voice check used 16 made-up clips, in quiet conditions, with no "not" in any sentence. So read the words before you send them, above all for a missing "not".

## Live, only after a new approval

**You have your own Sarvam key?** The short way is in the [README](../README.md#with-your-own-sarvam-key). This part is about the key of the game's owner.

**It ran once, on 25 December 2026:** 6 typed requests, see `evidence/live-trial-1/REPORT.md`. That approval is used up. Every further run needs its own, and it has to name the new total.

The first time in a page, it asks whether you are 18 or over and agree that your lines go to Sarvam. Nothing can be typed before that.

It starts only if all of these hold. If one is missing, it stops and says which. It never switches to test data by itself.

| Condition | Why |
|---|---|
| `--live` on the command line | Never live by accident |
| `SARVAM_API_KEY` | Held in memory by the server, sent only to Sarvam |
| `APPROVED_PLAY_ATTEMPTS`, a whole number from 1 to 300 | How many requests you approve in all |
| `APPROVED_PLAY_BUDGET_INR`, above 0 and at most 10 | How much you approve, separate from the tests |
| `PLAY_DATA_SETTINGS_CHECKED`, a past date | You looked at what Sarvam keeps |
| All 12 descriptions approved | As in Run 1 |
| An intact spending record with something left | Below |

**Live play is typed only.** Speech has no approval, so the program has no option that would send it.

### The first live trial

| Limit | Proposed |
|---|---|
| Requests to Sarvam, retries included | **10 in all**, about two rounds |
| Estimated spending before GST | **₹0.25** |

Both count over every start in this folder and never begin again at zero. A later approval has to name the new total, not what to add.

By estimate, a typed line in Run 1 cost about ₹0.002. Before a line is sent, ₹0.01 to ₹0.025 is set aside for it, and most of that is released when the answer arrives. Ten of the largest possible lines, all failed, still fit into ₹0.25.

The limit is worked out on this computer. It is not a Sarvam billing cap.

The commands, for after the approval. The key is typed hidden and is not saved:

```powershell
cd "C:\Users\peeta\Desktop\Sarvam Year-End Hackathon 2026\puriyudha"
```

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new("", (Read-Host "Sarvam key" -AsSecureString)).Password
```

```powershell
$env:APPROVED_PLAY_ATTEMPTS = "10"
```

```powershell
$env:APPROVED_PLAY_BUDGET_INR = "0.25"
```

Put in the date on which you checked the data settings:

```powershell
$env:PLAY_DATA_SETTINGS_CHECKED = "YYYY-MM-DD"
```

```powershell
node scripts/serve.ts --live
```

When you are done, press Ctrl+C and remove the key. Don't press Ctrl+C while she is thinking, because that loses the outcome of a request and closes live play:

```powershell
Remove-Item Env:SARVAM_API_KEY
```

## The spending record

`receipts/play/play-ledger.jsonl` gets a line before each request leaves and one outcome afterwards. It holds times and amounts, never a line you typed, a transcript or the key.

| What happened | On record | Live play |
|---|---|---|
| An answer arrived | What it really used | Goes on |
| No answer, an error or a senseless reply | "Kept": the full amount set aside still counts | Goes on |
| A reply used more than was set aside | What it really used | Closed, also at the next start |
| **The outcome could not be written** | The full amount set aside still counts, and `stopped.json` notes the real use if it is known | **Closed at once, for every server in this folder and at every later start.** The answer isn't shown |
| The server died with a request open | A request without an outcome | Closed at the next start |
| Sarvam refused the key or reports no credit | "Kept" | Closed until the next start |

**No command opens it again after a lost outcome. That is deliberate for the trial.** Keep the folder as it is, compare it with the usage shown in your Sarvam account, and take it to Dot. Deleting files in `receipts/play` is not a way to reopen it.

If the server is killed at the wrong moment, `ledger.lock` can stay behind. Check that no server is running before you delete it. If a request was open, live play stays closed anyway.

### What the record can't do

It guards against mistakes, crashes and several servers at once. **It does not protect against somebody who can change files in this folder.** Each line carries a hash of the line before, so an accidental change in the middle is noticed. These are not:

- whole requests removed from the end, together with their outcomes
- an older copy of the file put back
- the whole `receipts/play` folder deleted, or a second copy of the project
- a new file written with fresh hashes

Any of them gives back budget that was already spent. The only independent check is the usage shown in the Sarvam account.

## Only on this computer

The server started here answers to this computer alone, and only to its own page. Its spending record is a file in this folder, so it must not be put on the internet. The online version has its own server and its own record, and it isn't online yet. See `docs/ONLINE.md`.
