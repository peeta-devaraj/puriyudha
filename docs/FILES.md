# What each file does

New here? Read [HOW_IT_WORKS.md](HOW_IT_WORKS.md) first. The four files that matter most are `src/sarvam/prism.ts`, `src/core/belief.ts`, `src/web/answers.ts` and `src/client/app.ts`.

## At the top

| Folder | What is in it |
|---|---|
| `src/` | The code, see below |
| `public/` | The page, its style, her 52 recordings (`voice`) and the ten translations (`words`) |
| `fixtures/` | The recorded round, her answer to the wrong choice, and made-up input for the tests |
| `scripts/` | The commands, see below |
| `test/` | The tests, which can't reach the network |
| `receipts/` | What Sarvam was asked and what it cost by estimate. No line and no key |
| `evidence/` | Reports and screenshots of each step. [Index](../evidence/README.md) |
| `docs/` | These pages. `docs/video` holds the films, `docs/history` two papers from the work |
| `wrangler.jsonc` | The settings for Cloudflare, with the approved limits |

## The rules of the game: `src/core`, `src/learn`, `src/decks`

| File | Job |
|---|---|
| `src/decks/cs-ml.json`, `names.json` | The 12 cards, and their names in the letters of ten languages |
| `src/core/deck.ts` | Checks the deck file |
| `src/core/lines.ts` | Tidies any text into a line |
| `src/core/guard.ts` | Forbidden words, and which lines are admitted |
| `src/core/instructions.ts` | Spots orders to the listener |
| `src/core/belief.ts` | Entropy, lock, torn pair, observed change |
| `src/core/outcomes.ts` | Sorts each result into exactly one group |
| `src/core/round.ts` | One round as plain data: lines, readings and states |
| `src/core/doll.ts`, `gaze.ts` | How she reacts and where she looks, from her readings alone |
| `src/core/debrief.ts` | Recognition and facts, kept apart |
| `src/core/selfcheck.ts` | The player's own check and the second try. It never gets her guess |
| `src/core/voice.ts`, `sound.ts` | The steps of speaking one line, and the sound file that is sent |
| `src/core/words.ts`, `languages.ts` | The game's texts in the chosen language |
| `src/core/baseline.ts` | The non-AI comparison (TF-IDF similarity) |
| `src/learn/` | The four comparisons, the sums behind their pictures, and the captions of the recorded round |

## The page: `src/client`

| File | Job |
|---|---|
| `app.ts` | Puts everything together and reacts to the player |
| `stage.ts` | The doll, the lamps and the light |
| `view.ts`, `shelf.ts`, `dom.ts` | The texts and lists around the stage |
| `reflect.ts`, `compare.ts` | Looking back, and the small examples |
| `aloud.ts`, `microphone.ts` | Her voice, and the experimental microphone |
| `language.ts` | Choosing a language |

## Asking Sarvam: `src/sarvam`, `src/web`, `src/online`

| File | Job |
|---|---|
| `src/sarvam/prism.ts` | Builds the request, checks the reply, sends it |
| `src/sarvam/transport.ts` | Deadline, retry rule and safe errors, shared by all products |
| `src/web/answers.ts` | Answers the page: what she believes, and what was said. Used on your computer and online |
| `src/web/spending.ts` | The rules for reserving and settling an attempt, used in both places |
| `src/web/budget.ts`, `limiter.ts`, `gate.ts` | On your computer: the spending record, how often one player may ask, and the conditions for live play |
| `src/web/handler.ts`, `listen.ts` | On your computer: which files the page may load, and the server |
| `src/web/replay.ts`, `standin.ts` | The recorded round, and the stand-in that answers without a key |
| `src/online/worker.ts`, `site.ts` | The Cloudflare Worker |
| `src/online/counter.ts`, `budget.ts` | The one counter for all visitors, and how the Worker talks to it |
| `src/online/gate.ts` | The conditions for live play online |

## Voice, translations and the kickoff test

| File | Job |
|---|---|
| `src/speech/bulbul.ts`, `her-voice.ts` | The recordings of her lines, with their ledger |
| `src/speech/saaras.ts`, `wav.ts` and the rest | The speech test, and the experimental microphone |
| `src/words/` | The list of the game's texts, their translation and the checks on it |
| `src/runner/` | The kickoff test: its plan, conditions, ledger, run, marks and receipt |
| `src/runner/limits.ts`, `chain.ts` | What an attempt may cost, and the hash-chained file under all the ledgers |
| `src/settings.ts`, `src/config.ts` | Every setting, limit and pass mark, and their fingerprint |

## The commands: `scripts`

| File | Job |
|---|---|
| `serve.ts` | `npm start`: the game on your computer |
| `play-live.ts` | `npm run live`: the same with your own Sarvam key |
| `browser-check.ts` and `browser*.ts` | `npm run check-page`: plays the page in Chrome |
| `build-online.ts` | `npm run build-online`: writes the files for the public site |
| `check-online.ts` | Compares the public site with the approved version |
| `spike.ts` | The kickoff test |
| `speech.ts`, `her-voice.ts`, `languages.ts` | The speech check, the recordings and the translations |
| `pretend-host.ts`, `pretend-translator.ts` | Stand-ins for the Chrome check |
