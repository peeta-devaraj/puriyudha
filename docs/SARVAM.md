# Where Sarvam is used, and how to check it

**Sarvam Prism is the listener.** Without it there is no game: every guess she makes in a live round is one Prism answer. This page shows the exact place in the code, what was measured, and what is not live.

| Product | State | Where |
|---|---|---|
| **Sarvam Prism** (`sarvam-prism`) | The core of the game. **Answers players live on the public site since 28 December 2026** | `src/sarvam/prism.ts`, called for the page by `src/web/answers.ts` |
| **Saaras** (`saaras:v4`) | Used only in one check with computer-made voices. **Live play is typed only,** so no player's voice has been sent | `src/speech/saaras.ts`, run by `scripts/speech.ts`. The page's microphone button uses an offline stand-in |
| **Bulbul** (`bulbul:v4-flash`) | Her voice. Her own 52 lines were spoken once, on 26 December 2026, in the voice `ishita_en_stories`, and are kept with the game. The page plays those recordings. It never calls Bulbul, and nothing a player types is sent to it | `src/speech/bulbul.ts`, run by `scripts/her-voice.ts`. See `docs/HER_VOICE.md` |
| **Sarvam 105B** (`sarvam-105b`) | Translated the game into ten Indian languages, once, on 26 December 2026: what she says, the buttons, notices, key points and examples, 305 of the 309 texts in each language. Claude read them all and corrected more than a quarter. Nobody who speaks the languages has checked them yet | `src/words/translate.ts`, run by `scripts/languages.ts`. The results are in `public/words`, each with who made it. See `docs/LANGUAGES.md` |
| **Sarvam Translate** (`sarvam-translate:v1`) | Translated the four spoken sentences of the recorded round into the same ten languages | The same files |

## One line, one question to Prism

After each line, the server asks a single `choice` question at `https://api.sarvam.ai/v2/systemone`:

| Part of the request | What it holds |
|---|---|
| `state.heard_so_far` | The player's lines so far, at most five |
| `questions.concept.criteria` | The 12 concepts of the deck, each with a short description, plus **"not enough yet"** |

Prism returns a probability for each of the 13 options. A chatbot would answer with a sentence. Here the numbers are the game:

| What Prism says | What she does | Rule |
|---|---|---|
| One concept reaches 0.80 | Names it, right or wrong | `isLocked` in `src/core/belief.ts` |
| Two concepts are each above 0.25 | Says which two she is stuck between | `tornPair` in the same file |
| "Not enough yet" leads | Never names a concept | `isLocked` again |

**Nothing in the request says which card is secret.** The function that builds it has no way to receive a card. `test/blind.test.ts` compares the full request for all 12 cards, byte for byte.

## A real change of mind

From the recorded round, card: Dynamic Programming. These are Prism's own numbers from `receipts/run-1-20261225105059198.json`, requests 26 and 27.

| Line | Her top guess |
|---|---|
| "We break a bigger problem into smaller problems that are easier to handle." | **Recursion, 89.0%.** Sure, and wrong |
| "When the same smaller problem comes up again, we save its answer instead of solving it all over again." | **Dynamic Programming, 93.6%** |

The first line is just as true of recursion. The second says what only dynamic programming does. Finding that line is the skill the game trains.

The recorded round also lets you choose the line that doesn't help: "We keep going until the small problems are easy to solve." We asked Prism about that one too, on 28 December, and she got surer of the wrong idea: Recursion, 94.2%. The reply is in `fixtures/other-line.json`.

## What was measured

| | Kickoff test, 25 December | First live rounds, 25 December | Open public site, 28 December |
|---|---|---|---|
| Requests answered | 47 of 47, no retries | 6 of 6, no retries | 34 of 34 timed questions |
| Right concept first | 12 of 12 clear explanations. A comparison without AI (TF-IDF) got 4 of 12 | 6 of 6 lines, on two cards | 23 of 24 readings on all twelve cards, each with 80% or more |
| Vague explanations | Named a concept in 0 of 4 | Not tried | Not tried |
| Indian languages | Six ideas in Tamil-English and again in English: right, with 80% or more, in both for 6 of 6 | One round in Tamil-English | The card Queue in ten languages: right in 10 of 10, with 92.6% to 96.2% |
| Speed | 95% within 644 ms | Median 166 ms from our server to Sarvam and back | Median 219 ms, 95% within 759 ms, from a home in India to the site, Sarvam and back |
| Cost by estimate, before GST | ₹0.075 | ₹0.013 | Not worked out for each question |

The reports: [kickoff test](KICKOFF_TEST.md), [first live rounds](../evidence/live-trial-1/REPORT.md), [public site](../evidence/live-online-1/REPORT.md).

**AI helped to write all of these explanations.** The results show that the pipeline works. They say nothing about people, about learning, or about how often she is right with real players.

## What we learned about building on Prism

- **Use the probabilities, not `confidence`.** With 13 options, a probability of 0.80 comes back as a confidence of about 0.783, because it is rescaled. We record it and never use it.
- **Give it a way out.** Without "not enough yet", all of the probability would have to go to concepts, even after a vague line.
- **She can be led astray, and that is the point.** For the card Loop, a second line about "a smaller copy of the same job" moved her from Loop, 81.8%, to Recursion, 94.3%. A listener who could not be misled would teach nobody to be clear.
- **Short questions keep it fast and cheap.** One line uses about 400 to 500 tokens, by estimate ₹0.002.
- **Close neighbours stay close.** In the computer-voice check, Precision came first every time but never reached 0.80, because Recall kept about a fifth of the probability. The game turns that doubt into the question "what's different?"
- **Check every reply before showing it.** All 13 options must be there, add up to 1 and agree with the choice. Otherwise the page says that she didn't answer, and shows no guess.

## Check it yourself

None of these send anything or need a key.

```powershell
node --test "test/blind.test.ts"
```

```powershell
node scripts/spike.ts
```

```powershell
node evidence/live-trial-1/check.ts
```

The first compares the requests for all 12 cards. The second prints the plan of the kickoff test. The third checks the live rounds against their spending record.
