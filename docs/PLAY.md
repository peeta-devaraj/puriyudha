# Playing the game

Three ways to play:

| | Who answers | What you need |
|---|---|---|
| [On the public site](https://puriyudha.peetadevaraj.workers.dev) | The real Sarvam Prism, until the day's 600 shared questions are used up | A browser |
| On your computer, offline | A small stand-in that only looks for a few words, under a red TEST DATA banner | [Node](https://nodejs.org) 24 |
| On your computer, with your own Sarvam key | The real Sarvam Prism | Node 24 and a key |

The recorded round is the same everywhere, and needs nobody to answer.

For the second way:

```powershell
npm start
```

Open http://127.0.0.1:4180. No key is read and nothing leaves the computer. The microphone button works too, but the "transcript" is always the same test sentence, because nobody is listening. The third way is [below](#with-your-own-sarvam-key).

## One round

**See her change her mind** plays the recorded round first, one press at a time. You choose the line that tells the two ideas apart. If you choose the other one, you see what it does to her: she gets surer of the wrong idea. Then you try again. Everything she says there is a saved Prism reply, and the banner says so throughout. The answer to the wrong choice was asked for later, on 28 December 2026, because a player wanted to see it. The page gives that date, and [fixtures/other-line.json](../fixtures/other-line.json) holds the reply.

1. **Read.** Take a random card, or choose one from the steps. She covers her eyes. "Remind me what it means" shows the three approved points, and they go away when you start.
2. **Explain** without the three forbidden words, in English or any of the ten languages of the page, also mixed. Five lines at most. Each idea is a lamp, and its flame and name grow with her belief. From 80% she names one.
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

## With your own Sarvam key

```powershell
npm run live
```

It asks for your key, hidden while you type or paste it. Then it asks whether you have looked at what your Sarvam account keeps, and how many questions it may send in all: 60 if you just press Enter, 300 at most. If an answer is missing, it stops, and nothing is sent.

- **Typed only.** Speech has no approval, so the program has no option that would send it.
- The first time in a page, it asks whether you are 18 or over and agree that your lines go to Sarvam. Nothing can be typed before that.
- **Your number of questions counts over every start in this folder** and never begins again at zero. The download already holds the 6 of our own first round. To go on when they are used up, start it again with a higher total.
- A typed line cost about ₹0.002 by estimate. Before it is sent, ₹0.01 to ₹0.025 is set aside, and most of that is released when the answer arrives. The limit is worked out on this computer. It is not a Sarvam billing cap.
- To stop, press Ctrl+C, but not while she is thinking. That loses the outcome of a request, and then play stays closed in this folder.

### From a script

`npm run live` only collects the settings for `node scripts/serve.ts --live`. You can set them yourself. If one is missing or wrong, it says which and doesn't start. It never switches to test data by itself.

| Setting | Meaning |
|---|---|
| `SARVAM_API_KEY` | Held in memory by the server, sent only to Sarvam |
| `APPROVED_PLAY_ATTEMPTS`, from 1 to 300 | How many requests in all, retries included |
| `APPROVED_PLAY_BUDGET_INR`, above 0 and at most 10 | How many rupees in all, by estimate |
| `PLAY_DATA_SETTINGS_CHECKED`, a date as `YYYY-MM-DD` | The day you looked at what Sarvam keeps |
| `PORT` | Another address than 4180, if you need one |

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

**No command opens it again after a lost outcome. That is on purpose.** Compare the record with the usage shown in your Sarvam account first. After that, a fresh download of the game starts a fresh record.

If the server is killed at the wrong moment, `ledger.lock` can stay behind. Check that no server is running before you delete it. If a request was open, live play stays closed anyway.

### What the record can't do

It guards against mistakes, crashes and several servers at once. **It does not protect against somebody who can change files in this folder.** Each line carries a hash of the line before, so an accidental change in the middle is noticed. These are not:

- whole requests removed from the end, together with their outcomes
- an older copy of the file put back
- the whole `receipts/play` folder deleted, or a second copy of the project
- a new file written with fresh hashes

Any of them gives back budget that was already spent. The only independent check is the usage shown in the Sarvam account.

## Only on this computer

The server started here answers to this computer alone, and only to its own page. Its spending record is a file in this folder, so it must not be put on the internet. The public site has its own server and its own record. See [ONLINE.md](ONLINE.md).
