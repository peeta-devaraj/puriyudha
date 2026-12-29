# புரியுதா? Puriyudha?

**"Do you get it?"** Explain an idea without naming it, and watch her work out which one you mean.

An entry for the **Sarvam Year-End Hackathon**, track **Learn a New Skill**. The skill is explaining.

**[Open the game](https://puriyudha.peetadevaraj.workers.dev)** · [Watch the demo, 1:42 with sound](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-demo.mp4) · [Run it yourself](#run-it-yourself) · [How it uses Sarvam](#how-it-uses-sarvam)

[![She has just changed her guess from Queue to Stack, 94.7%. Press to watch the demo](docs/video/cover-demo.jpg)](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-demo.mp4)

In a hurry? [14 seconds](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-14-seconds.mp4), without sound.

On the public site you can watch a recorded round, which she speaks aloud, or take a card and explain it yourself. The real Sarvam Prism answers what you type. Everybody shares 600 questions a day and 2,000 in total. When they are used up, the recorded round still works. See [What works today](#what-works-today).

## Why

You read about recursion, you nod, and then somebody asks you to explain it. What comes out is true, but it would be just as true of a loop.

Most tutors explain to you. Here you explain, to a listener who doesn't know the answer and can honestly be wrong. If she thinks of the wrong idea, your words fitted that one too. Finding the line that tells the two apart is the exercise.

## A round

1. **Take a card**, for example Dynamic Programming, with three words you may not use.
2. **Explain it in your own words**, five lines at most. After each line, her belief moves between twelve ideas, and you see it: each idea is a lamp that grows as she believes in it.
3. **See the mix-up.** From 80% she names an idea, right or wrong. In the recorded round she is 89.0% sure of Recursion, and you choose the next line. The wrong one makes her surer still, 94.2%. The right one brings her to Dynamic Programming, with 93.6%.
4. **Look back.** You go through the three key points of the card and say which of your lines explained them. Then you explain it again, with only what you missed.

The marks are yours. She can recognise an idea from a description that is wrong, so a guess never counts as proof that you know the facts.

## In ten Indian languages

Every text of the game is there in ten languages besides English. Each link opens the game in that language:

| | | | | |
|---|---|---|---|---|
| [हिन्दी Hindi](https://puriyudha.peetadevaraj.workers.dev/?lang=hi) | [বাংলা Bengali](https://puriyudha.peetadevaraj.workers.dev/?lang=bn) | [தமிழ் Tamil](https://puriyudha.peetadevaraj.workers.dev/?lang=ta) | [తెలుగు Telugu](https://puriyudha.peetadevaraj.workers.dev/?lang=te) | [मराठी Marathi](https://puriyudha.peetadevaraj.workers.dev/?lang=mr) |
| [ગુજરાતી Gujarati](https://puriyudha.peetadevaraj.workers.dev/?lang=gu) | [ಕನ್ನಡ Kannada](https://puriyudha.peetadevaraj.workers.dev/?lang=kn) | [മലയാളം Malayalam](https://puriyudha.peetadevaraj.workers.dev/?lang=ml) | [ਪੰਜਾਬੀ Punjabi](https://puriyudha.peetadevaraj.workers.dev/?lang=pa) | [ଓଡ଼ିଆ Odia](https://puriyudha.peetadevaraj.workers.dev/?lang=or) |

![What she says when she is unsure, in all ten languages](docs/images/ten-languages.png)

The translations were made with Sarvam 105B and Sarvam Translate, and Claude corrected more than a quarter of them. Nobody who speaks these languages has checked them yet, and the page says so. She speaks aloud in English only. See [docs/LANGUAGES.md](docs/LANGUAGES.md).

## How it uses Sarvam

**Sarvam Prism is the listener. Without it there is no game.** A chatbot would answer with a sentence. Prism answers with a probability for every idea, and those numbers are the game: how far she sways, which lamps burn, when she is torn between two, and when she is sure.

| Product | What it does here | Code |
|---|---|---|
| **Sarvam Prism** | Decides what she believes after every line, between twelve ideas and "not enough yet" | [src/sarvam/prism.ts](src/sarvam/prism.ts) |
| **Bulbul** | Her voice: all 52 of her lines, recorded once and played by the page | [src/speech/bulbul.ts](src/speech/bulbul.ts) |
| **Sarvam 105B** | Translated the game into ten languages, 305 of the 309 texts in each | [src/words/translate.ts](src/words/translate.ts) |
| **Sarvam Translate** | Translated the four sentences of the recorded explanation | [src/words/translate.ts](src/words/translate.ts) |
| **Saaras** | Speaking a line instead of typing it. An experiment: checked once with computer-made voices, not open to players | [src/speech/saaras.ts](src/speech/saaras.ts) |

**She can't cheat.** Nothing in a request says which card is yours: for the same lines it is byte for byte the same whichever card you hold. [test/blind.test.ts](test/blind.test.ts) compares it for all twelve.

In the first test, Prism put the right idea first for 12 of 12 clear explanations, where a comparison without AI got 4 of 12, and it answered 95% of the time within 644 ms. AI helped to write those explanations, so this says nothing yet about real players. All the measurements are in [docs/SARVAM.md](docs/SARVAM.md).

## Run it yourself

You need [Node](https://nodejs.org) 24 or newer. There is nothing to install and no key to get.

1. Download the code:

   ```powershell
   git clone https://github.com/peeta-devaraj/puriyudha.git
   ```

2. Go into the folder:

   ```powershell
   cd puriyudha
   ```

3. Start it:

   ```powershell
   npm start
   ```

4. Open http://127.0.0.1:4180 and press **See her change her mind**, or take a card and explain it.

Without a key, a small stand-in answers your own rounds, under a red TEST DATA banner. It only looks for a few words. The recorded round shows real Prism replies. [docs/PLAY.md](docs/PLAY.md) explains a round in detail.

### With your own Sarvam key

Then the real Prism answers what you type. In the same folder:

```powershell
npm run live
```

It asks for three things: your key, whether you have looked at the data settings of your Sarvam account, and how many questions it may send. Then open http://127.0.0.1:4180 and press **Take a card**. The page asks once whether your lines may go to Sarvam.

- **The key** is typed hidden, stays in the memory of the program and is sent only to Sarvam.
- **A line** costs about ₹0.002 by our estimate. The game stops by itself after the number of questions you gave it, at most 300 and ₹10.
- The download already counts the 6 questions of our own trial, so the usual 60 leave you 54, enough for about ten rounds.

[docs/PLAY.md](docs/PLAY.md#with-your-own-sarvam-key) has the details, and how to start it from a script.

## What works today

| Part | State |
|---|---|
| Recorded round, with her voice | **Online.** Real Prism replies from 25 December 2026, labelled as recorded. Her answer to the wrong choice is from 28 December, and the page says so |
| Ten Indian languages | **Online** |
| Looking back, point by point, with a worked example of the mix-up | **Online** |
| Explaining it again with only what you missed | **Online,** in rounds of your own |
| Rounds of your own with the real Prism | **Online since 28 December 2026,** typed, within the limits in [docs/ONLINE.md](docs/ONLINE.md). Tested with about 75 real questions, with lines written by Claude: [the report](evidence/live-online-1/REPORT.md) |
| Speaking a line | Experimental, English only. No person's voice has been tested with it |
| Four pairs that are easy to mix up | A small example for each. Drafts by Claude, not reviewed, and the page says so |
| Checking facts | Not built. She recognises ideas and doesn't grade them |

## How it is built

No dependencies: TypeScript that Node runs as it is, a page without a framework, and a Cloudflare Worker with one Durable Object that counts for all visitors.

```mermaid
flowchart TB
  page["The page: your card, the rules, the doll"]
  server["A Cloudflare Worker, or your own computer"]
  prism["Sarvam Prism"]
  record["Spending record"]
  page -- "your lines, never the card" --> server
  server -- "13 probabilities" --> page
  server -- "lines + 12 descriptions" --> prism
  prism -- "13 probabilities" --> server
  server -- "set aside, then settle" --> record
```

[docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) follows one line from the keyboard to her face and explains the decisions behind it. [docs/HISTORY.md](docs/HISTORY.md) tells how it was made in five days, and what went wrong.

## Checks

| Command | What it does |
|---|---|
| `npm test` | All 905 tests, in about a minute. They send nothing |
| `npm run check-page` | Plays the page in the installed Chrome, offline, with 459 checks, and saves screenshots. Takes two to four minutes |
| `node scripts/check-online.ts <address> --open` | Compares every file of the public site with the approved version and looks whether live play is open. Asks for no guess |
| `node scripts/build-online.ts` | Writes the files for the online version to `dist/online`. Sends nothing |
| `node scripts/spike.ts`, `speech.ts`, `her-voice.ts`, `languages.ts` | The runs that used Sarvam. Without `--live` each prints its plan and limits, sends nothing and reads no key |

## What we don't know

- **Whether people learn from it.** Nobody has measured that. AI wrote or helped to write every explanation in our tests.
- **How often she is right with real players.** In our own test on the open site she named the right card in 23 of 24 readings, with clear lines written by an AI that knew the cards.
- **Whether the ten languages read well.** No speaker has checked them.

## Read more

| Page | About |
|---|---|
| [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) | The parts, one line step by step, and the decisions |
| [docs/HISTORY.md](docs/HISTORY.md) | The five days, who did what, and the mistakes |
| [evidence/README.md](evidence/README.md) | What was checked, with reports and screenshots |
| [docs/SARVAM.md](docs/SARVAM.md) | Each Sarvam product, where it is in the code and what was measured |
| [docs/PLAY.md](docs/PLAY.md) | A round step by step |
| [docs/LANGUAGES.md](docs/LANGUAGES.md) | How the ten languages were made |
| [docs/HER_VOICE.md](docs/HER_VOICE.md) | How her voice was made |
| [docs/ONLINE.md](docs/ONLINE.md) | The public site, and the limits for rounds online |
| [docs/KICKOFF_TEST.md](docs/KICKOFF_TEST.md) | The first test of Prism, its rules, and all the spending limits |
| [docs/FILES.md](docs/FILES.md) | What each file does |

## Credits

Concept and decisions by the owner, [peeta-devaraj](https://github.com/peeta-devaraj). Code, card drafts, the draft rubric and the documents were written by Claude Code, an AI. The doll is an original drawing, inspired by the bobblehead dolls of Thanjavur. Her voice is an AI voice made with Sarvam Bulbul. The demo was filmed on the public site on 28 December 2026, in English and in Hindi, with real answers from Sarvam Prism and her own voice. Some waiting is cut and two parts run faster, the mouse pointer is drawn on, and the music was made for it by a program. The two older videos, [14 seconds](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-14-seconds.mp4) and [a full recorded round](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-full-round.mp4), are recordings of the site from 26 December, without sound.
