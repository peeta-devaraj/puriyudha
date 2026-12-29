# How it works

The game asks one small question again and again: **which idea do these lines describe?** Sarvam Prism answers it with thirteen probabilities. Everything else here turns those numbers into something you can play, keeps the answer honest, or keeps the bill small.

There are no dependencies. The code is TypeScript that Node 24 runs as it is, and the page gets the same code with the types taken out.

## The parts

```mermaid
flowchart TB
  subgraph Browser["The page, in the browser"]
    saved["Recorded round, her voice, ten languages<br/>public, fixtures"]
    card["Your card<br/>never leaves the page"]
    round["One round<br/>src/core"]
    doll["The doll and the lamps<br/>src/client"]
  end
  subgraph Host["Cloudflare, or your own computer"]
    answers["Checks the lines, asks, checks the reply<br/>src/web/answers.ts"]
    record["Spending record<br/>one for everybody"]
  end
  prism["Sarvam Prism"]
  card --> round
  saved --> doll
  round --> doll
  round -- "the lines, nothing else" --> answers
  answers -- "13 probabilities" --> round
  answers -- "may I send one?" --> record
  answers -- "lines + 12 descriptions" --> prism
  prism -- "13 probabilities" --> answers
```

| Part | Files | Job |
|---|---|---|
| **Rules of the game** | `src/core` | Pure functions over plain data: forbidden words, belief, what she does, looking back. No network and no screen, so they are easy to test |
| **The page** | `src/client`, `public` | Draws what the rules say. Works without a server for the recorded round |
| **Answering** | `src/web` | The one place that may ask Sarvam. The same code runs on your computer and online |
| **Online** | `src/online` | A Cloudflare Worker, and one Durable Object that counts for all visitors |
| **Sarvam** | `src/sarvam`, `src/speech`, `src/words` | Builds each request and checks each reply |
| **The kickoff test** | `src/runner` | Measured Prism before any game was built |

Every file is listed in [FILES.md](FILES.md).

## One line, from your keyboard to her face

```mermaid
sequenceDiagram
  participant P as You
  participant B as The page
  participant S as The server
  participant C as Spending record
  participant A as Sarvam Prism
  P->>B: a line
  B->>B: forbidden word? Then she doesn't hear it, and nothing is sent
  B->>S: your lines so far
  S->>S: tidy, short enough, not an order to her?
  S->>C: set aside the most this can cost
  C-->>S: yes, or closed, or used up
  S->>A: lines + 12 descriptions + "not enough yet"
  A-->>S: 13 probabilities
  S->>S: all 13 there, adding up to 1, matching the choice?
  S->>C: what it really used
  S-->>B: the 13 probabilities
  B-->>P: she sways, looks, names an idea or says she is unsure
```

If anything goes wrong on the way, she says that she couldn't answer. The page never shows a made-up guess.

## From numbers to a doll

| What Prism says | What you see | Rule |
|---|---|---|
| How spread out the numbers are | How far she sways | `normalisedEntropy` in `src/core/belief.ts` |
| Every idea with at least 10% | She glances at it, at most three | `src/core/gaze.ts` |
| Two ideas above 25% | She says which two she is stuck between | `tornPair` |
| One idea at 80% or more | She names it, right or wrong | `isLocked` |
| "Not enough yet" leads | She names nothing | `isLocked` |

The thresholds are in [`src/settings.ts`](../src/settings.ts). 80% was fixed on 24 December, before Prism had answered a single request, and was never moved.

## Decisions that shaped it

**She can't be told the answer.** The function that builds a request takes the lines and the twelve descriptions. It has no parameter for the card, so there is nothing to leak. [`test/blind.test.ts`](../test/blind.test.ts) compares the requests for all twelve cards byte for byte. The doll and the voice don't get the card either: she reacts to her own numbers and doesn't know whether she is right.

**She may be unsure.** "Not enough yet" is a thirteenth option. Without it, all of the probability would have to go to an idea, even after a vague line.

**Recognising isn't checking.** She can guess an idea from a description that is wrong. So a right guess ends nothing and proves nothing. After the round you mark the three key points yourself, each with one of your lines beside it, and the page calls it your own mark. There is a [test set](FACT_CHECK_EVAL.md) for a checker, but no checker: grading facts badly would teach people wrong things.

**Money is set aside before it is spent.** Every attempt goes on record with the most it can cost before it leaves, and is corrected afterwards. If an outcome can't be written down, play closes instead of guessing. [ONLINE.md](ONLINE.md) has the limits, and what they can't do.

**It works when Sarvam doesn't.** The recorded round, her voice and all ten languages are files. They need no key and no server code, so somebody who comes after the day's 600 questions still gets the idea of the game.

**What a player types is not kept.** The game stores times and amounts, never a line. The lines do go to Sarvam, and the page asks before the first one.

## How it is tested

| Kind | How many | What it covers |
|---|---|---|
| Tests in Node, `npm test` | 905 | Rules, requests, replies, limits, and the ways a request can fail. The network is blocked, and Sarvam is pretended |
| Checks in a real Chrome, `npm run check-page` | 459 | Whole rounds with mouse and keyboard, on a phone and a laptop, in all ten languages, with a slow or broken server |
| Attack on the spending limits, part of the tests | 400 runs | A pretended host that loses messages, crashes and stops halfway. The bill never passed a limit |
| Real questions on the public site | about 75 | [The report](../evidence/live-online-1/REPORT.md) |

Many of the tests were tested too: faults were planted in copies of the code to see whether a test notices. Where one didn't, it was sharpened. The reports are in [evidence](../evidence/README.md).

## What it doesn't do

- **Nobody has measured whether people learn from it.** AI wrote or helped to write every explanation used in the tests.
- It doesn't check facts, and says so.
- It knows twelve ideas from computer science and machine learning. Another deck needs twelve cards with descriptions a person has approved, and new tests of how well Prism tells them apart.
- A player's voice has never been sent to it. The microphone is an experiment on your own computer.
- The ten languages haven't been read by anybody who speaks them.
