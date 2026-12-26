# What each file does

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
| `scripts/` | The commands listed in the README |
