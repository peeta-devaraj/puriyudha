# The game in ten Indian languages

The game's own texts were translated on 26 December 2026 by two of Sarvam's models. Claude read them and corrected about a quarter. **Nobody who speaks these languages has checked them yet,** and the page says so.

The languages are Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi and Odia. Both of Sarvam's translation models know them.

## What a player gets

- A row at the top of the first screen, with each language in its own letters. On a phone the row can be pushed sideways, and the language in use comes first. The choice is part of the address, for example `/?lang=hi`, so a link opens the game in that language. Nothing is stored in the browser.
- Everything the page says in that language: what she says, the buttons, the recorded round, the key points and the worked examples.
- The names of the twelve ideas stay in English, spelled out below in the letters of the language. That is how they are taught and asked for in exams.
- In the recorded round, each line has its translation, and under it the English that Prism really got.
- She is silent. Her voice was recorded in English, and another language would need other recordings. The microphone stays on the English page too.

A player's own lines are never translated. Prism gets them as they were typed. The guard against naming the card knows the twelve names in the letters of all ten languages.

## Who translates what

| Texts | How many | Translated by | Why |
|---|---|---|---|
| The sentences of the recorded explanation | 4, with 309 characters | Sarvam Translate, `sarvam-translate:v1` | They mean the same anywhere. In Hindi and Tamil samples it was right and used the right alphabet, while `mayura:v1` mixed in much English and got a sentence wrong |
| Everything else: what she says, the buttons, notices, key points and examples | 305 | Sarvam 105B, `sarvam-105b` | "Back" or "missed" means nothing alone. 105B is told what each text is for |
| Corrections, and texts that never came back right | 904 of all 3,090 | Claude | See below. Each is marked `claude` in its file |

At first Sarvam Translate got everything she says and the story too. But a translation model can't be told what a sentence is about: "recursion" came back as "recycling" in Tamil and as "repetition" in Bengali, and she was polite in one sentence and rude in the next.

Every text is translated once, beforehand, and kept with the game in `public/words`. So choosing a language sends nothing to Sarvam and costs nothing. The scripts read the texts from the code and the page itself, see `src/words/catalogue.ts`. Nothing a player types can get there.

## When a translation is used

A program checks each one. It isn't empty, has letters of that language and no other English words than the names that stay, keeps every number and every part that is filled in later, and has a likely length. One that fails is asked for again, with the reason. A language is offered only when all 309 texts are there. If an English text changes, its old translations are no longer used.

**The first real run was stopped and thrown away.** 105B had left out a text in the middle of a list and put every later translation one place too early. Facts stood beside the translation of other facts, and each one looked fine on its own. It showed only when Claude read the Hindi. Since then 105B has to repeat the English beside each translation, and one that stands beside the wrong English isn't used. A list holds 10 texts, and fewer when some have to be asked for again.

No program can tell whether a sentence reads well. Claude read all ten languages. The usual mistakes: "your marks" as school grades, "not quite" as "not at all", "the newest leaves first" as the leaves of a tree, and wrong words for "bangle", which came out as "thefts" in Punjabi. Some texts in Kannada and Odia were only the English, spelled in the letters of the language, and the program refuses those now. The rest was asked for again with a clearer note, or corrected by Claude. Claude is an AI too, so this is no check by a person. Until somebody who speaks the language has read it, the page says that nobody has.

## What it costs

Translate costs ₹2 for 1,000 characters, and 105B ₹10 for a million tokens in and ₹25 out, all before GST. The owner allowed ₹60 for everything together. The script counts more than Sarvam should charge: for Translate the price of the characters and some more, for 105B the tokens Sarvam reports and a quarter on top, and for a failed request the most it could have cost.

Counted this way, everything came to **₹46.02 in 854 requests**, with the samples and the run that was thrown away. The list is in `receipts/languages/ledger.jsonl`. This limit is kept on this computer. It is not a Sarvam billing cap, and the real bill isn't known here.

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

Then everything, with the model you chose. If it stops, the same command asks only for what is missing. To stop it yourself, make an empty file `dist/languages-stop.txt`:

```powershell
node scripts/languages.ts --live --model sarvam-translate:v1
```

At the end, forget the key:

```powershell
Remove-Item Env:SARVAM_API_KEY
```

## How it is tested

- `test/languages.test.ts`: no text of the page or the program is missing from the list, what each request holds, the limits, the checks on a translation, a list that is shifted by one place, both servers, and the names in every language's letters.
- The part `words` of the Chrome check: made-up words in the right letters, a little longer than the English. It plays the recorded round and a round of one's own in Hindi and looks for any English that is left. Then it opens all ten languages on a phone and a laptop and looks for anything cut off.
- The part `translated` does the same with the real translations.
