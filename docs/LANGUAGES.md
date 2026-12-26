# The game in ten Indian languages

Everything needed is built and tested with made-up translations. **The real ones don't exist yet,** so the page has no language menu. Making them takes requests to Sarvam, which the owner hasn't approved yet.

The languages are Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi and Odia. Both of Sarvam's translation models know them.

## What a player gets

- A menu on the first screen, with each language in its own letters. The choice is part of the address, for example `/?lang=hi`, so a link opens the game in that language. Nothing is stored in the browser.
- Everything the page says in that language: what she says, the buttons, the recorded round, the key points and the worked examples.
- The names of the twelve ideas stay in English, spelled out below in the letters of the language. That is how they are taught and asked for in exams.
- In the recorded round, each line has its translation, and under it the English that Prism really got.
- She is silent. Her voice was recorded in English, and another language would need other recordings. The microphone stays on the English page too.

A player's own lines are never translated. Prism gets them as they were typed. The guard against naming the card knows the twelve names in the letters of all ten languages.

## Who translates what

| Texts | How many | Translated by | Why |
|---|---|---|---|
| The story: what she says, and the recorded round | 22, with 1,311 characters | Sarvam Translate (`mayura:v1` or `sarvam-translate:v1`, to be chosen from samples) | Whole sentences. The request can say that a woman speaks |
| Buttons, labels, notices, key points and examples | 287, with 12,795 characters | Sarvam 105B | "Back" or "missed" means nothing alone. 105B can be told what each text is for |

Every text is translated once, beforehand, and kept with the game in `public/words`. So choosing a language sends nothing to Sarvam and costs nothing. The scripts read the texts from the code and the page itself, see `src/words/catalogue.ts`. Nothing a player types can get there.

## When a translation is used

A program checks each one: it isn't empty, has letters of that language, keeps every part that is filled in later, and has a likely length. A sentence that Sarvam Translate gets wrong this way goes to 105B. A language is offered only when all 309 texts are there. If an English text changes, its old translations are no longer used.

No program can tell whether a sentence reads well. So until a person who speaks the language has read them, the page says that nobody has.

## What it costs

Translate costs ₹2 for 1,000 characters, and 105B ₹10 for a million tokens in and ₹25 out, all before GST. For all ten languages that is ₹26.22 for the story and, by a rough estimate, ₹3 to ₹5 for the rest. Two short samples with both models cost about ₹1.

The script sets aside more than that before each request, because it can't know the size of an answer: ₹32.77 and ₹20.58. It never goes above the limit the owner sets, nor above ₹60. This limit is kept on this computer. It is not a Sarvam billing cap.

## Making them

A dry run sends nothing and needs no key:

```powershell
node scripts/languages.ts
```

The rest is for the owner. First the limit in rupees for everything together, and the key, which isn't shown while you paste it:

```powershell
$env:LANGUAGES_BUDGET_INR = "60"
```

```powershell
$env:SARVAM_API_KEY = [Net.NetworkCredential]::new("", (Read-Host "Sarvam key" -AsSecureString)).Password
```

Two sentences in Hindi and Tamil, with both models, to choose from. They land in `dist/translation-samples.json`:

```powershell
node scripts/languages.ts --live --try
```

Then everything, with the model you chose. If it stops, the same command asks only for what is missing:

```powershell
node scripts/languages.ts --live --model mayura:v1
```

At the end, forget the key:

```powershell
Remove-Item Env:SARVAM_API_KEY
```

## How it is tested

- `test/languages.test.ts`: no text of the page or the program is missing from the list, what each request holds, the limits, the checks on a translation, both servers, and the names in every language's letters.
- The part `words` of the Chrome check: made-up words in the right letters, a little longer than the English. It plays the recorded round and a round of one's own in Hindi and looks for any English that is left. Then it opens all ten languages on a phone and a laptop and looks for anything cut off.
