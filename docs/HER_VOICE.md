# Her voice

She can say her lines aloud, in a voice made with Sarvam's Bulbul (`bulbul:v4-flash`). **The recordings for the game don't exist yet.** The code is finished and tested against a stand-in. On 26 December 2026 the owner approved up to ₹5 and had one line spoken in each of the three voices, to choose from: 3 requests, ₹0.27 set aside. Until a voice is chosen and recorded, the game is silent and shows no button.

## Why recordings, and not a call for each guess

She has 52 lines: 4 fixed ones, and 4 about each of the 12 concepts. So each is spoken once, beforehand, and kept with the game.

- Visitors hear her in the recorded round too, while live play is closed.
- Playing a line sends nothing to Sarvam and costs nothing.
- Nothing a player types can reach Bulbul. The script reads its lines from `everyClip` in `src/core/doll.ts`, the same place her bubble gets them.

When she is torn between two ideas, the bubble names both. The recording says "I'm stuck between two ideas", because naming every pair would take 132 more.

## Making them

A dry run sends nothing and needs no key:

```powershell
node scripts/her-voice.ts
```

The rest is for the owner. First the limit in rupees for everything together, and the key, which isn't shown while you paste it:

```powershell
$env:HER_VOICE_BUDGET_INR = "5"
```

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new("", (Read-Host "Sarvam key" -AsSecureString)).Password
```

One line in each of three voices, to choose from. They land in `dist/voice-samples`:

```powershell
node scripts/her-voice.ts --live --try
```

Then every line in the voice you chose. If it stops, the same command makes only what is missing:

```powershell
node scripts/her-voice.ts --live --voice ishita_en_stories
```

At the end, forget the key:

```powershell
Remove-Item Env:SARVAM_API_KEY
```

| | Requests | Set aside, by estimate |
|---|---|---|
| Choosing a voice | 3 | ₹0.27 |
| All 52 lines | 52 | ₹3.88 |
| The most that can be approved, ever | 200 | ₹10 |

The estimate is ₹2 per 1,000 characters plus a quarter. Every attempt is written down in `receipts/her-voice/ledger.jsonl` before it is sent, and counts in full even if it fails. This limit is kept on this computer. It isn't a cap at Sarvam.

## What keeps them honest

- The first screen says that her voice is an AI voice.
- `public/voice/clips.json` lists the words, the voice and the fingerprint of each recording. One that was changed, or that no longer matches her bubble, isn't used.
- She speaks only after the player has pressed something. "Turn her voice off" is on every screen, and she stops when the player starts to record a line.
- Like the rest of the stage, the voice is never told which card was drawn.
