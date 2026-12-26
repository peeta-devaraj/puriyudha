# Puriyudha?

**புரியுதா? "Do you get it?"** A Sarvam Year-End Hackathon entry for Learn a New Skill.

**[Watch her change her mind](https://puriyudha.peetadevaraj.workers.dev).** This is a recorded round with real Sarvam Prism replies. Live play is closed there, so the site sends nothing to Sarvam.

[![She has just changed her guess from Recursion to Dynamic programming, 93.6%. Press to watch the recording](docs/video/cover.jpg)](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-14-seconds.mp4)

**Watch it as a video:** [14 seconds](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-14-seconds.mp4) or [the full round, 42 seconds](https://cdn.jsdelivr.net/gh/peeta-devaraj/puriyudha@main/docs/video/puriyudha-full-round.mp4). Both are screen recordings of the public site, made on 26 December 2026 without sound. The mouse pointer was drawn on for the recording. The replies are the saved ones from Sarvam Prism, as the bar at the top says.

You explain a concept without naming it. A listener holds a probability for every concept in a deck, and nothing tells her which one is yours.

## What is here so far

| Part | State |
|---|---|
| Kickoff test of Sarvam Prism | Run 1 done on 25 December 2026: 47 of 47 answered, all six marks passed. The explanations were AI-assisted, so this shows the pipeline works and nothing about learning |
| Typed round in the browser, English, Tamil or both | A complete round works offline, with a stand-in under a TEST DATA banner. **Two short rounds also ran live with Sarvam Prism on 25 December 2026,** one in English and one in Tamil-English, with lines written by Claude: `evidence/live-trial-1/REPORT.md` |
| Speaking a line, English only | Optional and experimental. You check the words before she gets them. No person's voice has been tested with it |
| Her voice | She says her lines aloud, in an AI voice made with Sarvam Bulbul. All 52 lines were recorded once, so playing costs nothing and sends nothing. See `docs/HER_VOICE.md` |
| Ten Indian languages | Every text of the game, translated with Sarvam Translate and Sarvam 105B, and partly corrected by Claude. Nobody who speaks the languages has checked them yet. See `docs/LANGUAGES.md` |
| On the internet | **Online since 26 December 2026 with the recorded round only, which she now speaks aloud:** https://puriyudha.peetadevaraj.workers.dev. Live play for visitors is built and tested against a stand-in, and closed. See `docs/ONLINE.md` |
| Recorded round | Real Prism replies from Run 1, labelled as recorded, now told as a short tutorial |
| Looking back | You check the three approved points yourself, choose which of your lines you count as evidence, and can explain the card again. Your marks are not grades |
| Four confusing pairs | A small example for each. **Draft by Claude, not reviewed.** The page says so |
| Speech test with people | Prepared, never run. No recordings exist |
| Computer-voice check | A separate technical check with computer-made clips, run once and closed. It works and is fast. English kept its meaning in 8 of 8 transcripts, Tamil-English in 7 of 8 in each mode. It says nothing about how well people are understood. See `docs/COMPUTER_VOICES_RESULTS.md` |
| Fact checking | Not built. The key points are approved as content, but nothing grades with them. A frozen, AI-assisted test set for a later checker is in `docs/FACT_CHECK_EVAL.md`, and nothing uses it |

A guess means that the words pointed to one option on a list. It does not show human-like understanding, true facts or language ability.

## Run it

You need Node 24 or newer. There is nothing to install.

```powershell
npm start
```

Then open http://127.0.0.1:4180. Only this computer can reach it. It plays offline and reads no key. `docs/PLAY.md` explains a round, the microphone, and what live play would need.

| Command | What it does |
|---|---|
| `node --test "test/*.test.ts"` | All tests, offline |
| `node scripts/browser-check.ts` | Plays the page in the installed Chrome, offline, and saves screenshots. Takes two to four minutes |
| `node scripts/build-online.ts` | Writes the files for the online version to `dist/online`. Sends nothing |
| `node scripts/spike.ts` | Dry run of the kickoff test |
| `node scripts/speech.ts` | Dry run of the speech test. See `docs/SPEECH_TEST.md` |
| `node scripts/speech.ts --computer-voices` | Dry run of the computer-voice check. See `docs/COMPUTER_VOICES.md` |
| `node scripts/her-voice.ts` | Dry run of the recordings of her voice. See `docs/HER_VOICE.md` |
| `node scripts/languages.ts` | Dry run of the translations into ten languages. See `docs/LANGUAGES.md` |

Dry runs print the plan, the limits and what is left. They send nothing and read no key.

**How Sarvam Prism plays the listener, with the exact files and the measured results: `docs/SARVAM.md`.**

## The blind rule

> For the same admitted lines and the same deck, the request is byte-for-byte identical whichever card is secret.

Only `src/core/guard.ts` may be told which card is secret. The function that builds the request takes admitted lines and the options, and has no way to receive a card. In the page, that check runs in the player's own browser, so the server never learns which card was drawn. `test/blind.test.ts` compares the full request for all 12 cards.

## Limits of the kickoff test

The speech test has its own ledger and its own limits: 60 attempts and ₹5. So does the computer-voice check: 60 attempts and ₹3. So would the recordings of her voice: 200 attempts and ₹10 at most, of which the owner approved ₹5 and 55 attempts used ₹4.145. So would the translations of the game: 1,000 attempts and ₹60 at most, none approved or used so far. Live play has its own too. The owner approves its number of requests and its rupees at the start, and 10 requests and ₹0.25 are proposed for the first trial. See `docs/PLAY.md`.

**None of these ledgers protects against somebody who can change the files.** They catch accidents. Whole lines removed from the end, or an older copy put back, are not noticed.

| | One run | Both runs together |
|---|---|---|
| Planned requests | 47 | 94 |
| Most attempts, retries included | 60 | 120 |
| Estimated local limit before GST | | ₹10 |

**The rupee limit is an estimate, not a guarantee.** It lives on this computer and is worked out from request sizes and list prices. Sarvam has no such cap, so one oversized bill can pass it. The program reserves an estimate in `receipts/ledger.jsonl` before every attempt and refuses an attempt that would not fit. If a reply reports more usage than was reserved for it, the measured figure is recorded, the run stops there and the receipt shows the gap.

## Who wrote the explanations

The explanations file must declare its `provenance` as exactly one of these:

| Value | Meaning |
|---|---|
| `human-authored` | The owner wrote every line without AI |
| `ai-assisted-development` | AI wrote, translated or edited at least one line |

Without a valid value, live mode refuses to start. Every receipt records the value and one SHA-256 of the whole set, never the text. The program cannot check who really wrote a line.

**Results on AI-assisted input only show that the pipeline works.** They are not evidence about human explanations or about learning in either language.

## Live mode of the kickoff test

Only the owner runs it. It refuses to start unless all of these hold:

- `--live` and `--run 1` or `--run 2`
- `SARVAM_API_KEY` is set, and `APPROVED_BUDGET_INR` is above 0 and at most 10 for both runs together
- every card has `description_approved: true`
- `fixtures/owner-explanations.json` declares its provenance and has all 22 entries, with 3 to 5 lines each
- no clear or pair entry says its own card's name
- no other run is in progress, and the ledger is intact

Run 2 also needs a run 1 that was used, `--change-note "what changed"`, and the same explanations with the same provenance as run 1. If run 1 was complete, the settings must have changed too. **So the set you use for run 1 is the only set the two runs can test.**

Do both runs from this one folder. The ledger lives here, and a second copy of the folder would start its own count.

If a run is killed, `receipts/run.lock` stays behind on purpose. Check that nothing is running, then delete it.

## Files

| File | Job |
|---|---|
| `src/settings.ts` | Every setting, limit and pass mark |
| `src/config.ts` | The settings plus their fingerprint |
| `src/decks/cs-ml.json` | The 12 cards |
| `src/core/deck.ts` | Checks the deck file |
| `src/core/guard.ts` | Forbidden words, and which lines are admitted |
| `src/core/belief.ts` | Entropy, lock, torn pair, observed change |
| `src/core/outcomes.ts` | Sorts each result into exactly one group |
| `src/core/round.ts` | One round as plain data: lines, readings and states |
| `src/core/doll.ts` | How she reacts, from her readings alone |
| `src/core/debrief.ts` | Recognition and facts, kept apart |
| `src/core/gaze.ts` | Where she looks, from her readings alone |
| `src/core/selfcheck.ts` | The player's own check and the second try. It never gets her guess |
| `src/learn/` | The four comparisons, the sums behind their pictures, and the tutorial's captions |
| `src/core/instructions.ts` | Spots orders to the listener |
| `src/core/lines.ts` | Tidies any text into a line |
| `src/core/baseline.ts` | The non-AI comparison (TF-IDF similarity) |
| `src/sarvam/prism.ts` | Builds the request, checks the reply, sends it |
| `src/sarvam/transport.ts` | Deadline, retry rule and safe errors, shared with Saaras |
| `src/core/voice.ts`, `src/core/sound.ts` | The steps of speaking one line, and the sound file that is sent |
| `src/speech/her-voice.ts`, `src/client/aloud.ts` | The recordings of her own lines, with their ledger, and the page playing them |
| `src/core/words.ts`, `src/words/`, `src/client/language.ts` | The game's own texts: the list of them, their translations with a ledger, and the page showing them |
| `src/web/answers.ts` | Answers the page: what she believes, and what was said. Used here and online |
| `src/web/spending.ts` | The rules for reserving and settling an attempt, used here and online |
| `src/web/handler.ts` | The files the page may load on this computer |
| `src/web/budget.ts` | The spending record of live play on this computer |
| `src/online/` | The online version: the counter for all visitors, its conditions and the Worker |
| `src/web/gate.ts` | The conditions for live play |
| `src/web/limiter.ts` | How often one player may ask |
| `src/web/` | Also the local server, the offline stand-in and the recorded round |
| `src/client/`, `public/` | The page |
| `src/speech/` | The speech test |
| `src/runner/limits.ts` | What an attempt may cost, and when one is refused |
| `src/runner/chain.ts` | The hash-chained file under all the ledgers |
| `src/runner/input.ts` | Provenance and the input hash |
| `src/runner/plan.ts` | The 47 requests of a run |
| `src/runner/gate.ts` | The live-mode conditions |
| `src/runner/ledger.ts` | Attempts, money and the run lock |
| `src/runner/run.ts` | Sends a run and knows when to stop |
| `src/runner/score.ts` | Counts outcomes and applies the pass marks |
| `src/runner/receipt.ts` | One JSON record per run, with no explanation text and no key |
| `scripts/` | The commands above |

## Credits

Concept and decisions by the owner. Code, card drafts and the draft rubric written with Claude Code. The doll is an original drawing, inspired by the bobblehead dolls of Thanjavur. Each receipt says whether its explanations were human-authored or AI-assisted.
