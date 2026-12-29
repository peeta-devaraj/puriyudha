# The game on the internet

**Online since 26 December 2026, with live play open since 28 December:** https://puriyudha.peetadevaraj.workers.dev. The owner made these two decisions separately. The Sarvam key is a secret in the owner's Cloudflare account, and is nowhere in this repository.

## What visitors get

| State | What works |
|---|---|
| Online, live play closed | The page, the recorded round and looking back at it. Nothing goes to Sarvam, and the strip at the top says RECORDED DEMO ONLY. |
| Online, live play open | The same, plus rounds of their own, typed, until a limit is reached. **This is how it is now** |

Before the first line of their own, visitors see what happens to it. They go on with "I'm 18 or over and I agree" or watch the recorded round instead. The answer is asked again each time the page is opened, because nothing is saved in the browser. The microphone isn't offered.

**Only the page asks.** The server can't tell whether somebody agreed, or how old they are. Somebody who writes their own program can send lines without seeing the question. The limits below hold for them too.

## How it is built

| Part | Job |
|---|---|
| Cloudflare's file server | Serves the page. It needs no code of ours, so the recorded round works even if the rest is down, and it is there before the page knows whether live play is open |
| `src/online/site.ts`, a Worker | Answers `/api/open` and `/api/believe`. Holds the key |
| `src/online/counter.ts`, one Durable Object | The spending record. There is one for the whole world, and it takes one message at a time |

The rules for answering are the ones used on this computer (`src/web/answers.ts`), and Sarvam gets the same request, byte for byte. Nothing has to be installed on this computer: Cloudflare builds from GitHub. The free plan covers all of it.

## The limits

| Limit | Value | Where |
|---|---|---|
| Money in total | What you approve, at most ₹10 | `APPROVED_ONLINE_BUDGET_INR` |
| Requests in total, retries included | What you approve, at most 3,000 | `APPROVED_ONLINE_ATTEMPTS` |
| Requests in a day, by the clock in India | What you approve | `APPROVED_ONLINE_ATTEMPTS_PER_DAY` |
| Requests at the same moment, everybody together | 1. Others wait their turn for up to 5 seconds, then hear that she is busy | `src/online/counter.ts` |
| How old a question may be when it starts a request, also when trying again | 12 seconds, because Cloudflare stops a question 30 seconds after its visitor has left | `src/settings.ts` |
| Requests in a minute, everybody together | 30 | `src/settings.ts` |
| One address | 20 a minute, 120 an hour | `src/settings.ts` |

**One address is not one person.** Everybody on a campus or office network may share one, and then they share its 20 a minute. Whoever is over the limit hears that she is busy and can try again a little later, or watch the recorded round.

The totals count over every opening and never go back to zero. This record is separate from the one on this computer, so its limits come on top of those.

**The rupees are an estimate, as everywhere in this project.** They are worked out from request sizes and list prices, and a request is refused if its largest expected cost doesn't fit. Sarvam has no such cap.

## What closes live play

| What happened | Until |
|---|---|
| The day's limit is reached | Midnight in India |
| A total is reached | You approve a higher total |
| Sarvam refuses the key, or there is no credit | You give a new `ONLINE_OPENING` |
| A reply cost more than was set aside for it | You give a new `ONLINE_OPENING` |
| The outcome of a request couldn't be recorded the normal way, or doesn't fit what is on record | You give a new `ONLINE_OPENING`. It is recorded with the highest amount known, what it cost or what was set aside |
| Not even that got through, and 30 seconds have passed | You give a new `ONLINE_OPENING`, or the outcome arrives after all. The full amount stays counted |
| The spending record can't be reached or read | It works again. Nothing is sent without it |

**While the outcome of a request is missing, nobody else's is sent.** So whatever goes wrong, at most one cost is unknown. A refused key and the closing are recorded in the same step, so one can't be there without the other. The counter gives each request its own number and never the same one twice, so nobody can cancel or finish somebody else's request by mistake.

Before you reopen it, compare the usage in your Sarvam account with what you approved. The recorded round goes on in every case.

## What is kept, and where

| Who | What |
|---|---|
| This game | For each request the time, the amount and the outcome. Never a line, a card or an address |
| The page | The player's lines and marks, in that tab, until it is closed or loaded again |
| This game, in memory only | How often each address asked in the last hour, for the limits above. For IPv6 it is the first half of the address. Old entries are removed when somebody asks later, or when Cloudflare lets the counter rest, so not at a fixed time |
| Cloudflare | It sees addresses, as every host does. Our own logs are switched off |
| Sarvam | The lines. What it keeps depends on your account's data settings |

## Step 1: online, with live play closed

**The site follows the branch `online`, and nothing else.** It moves only when you approve another version. Pushing to `main` or to a work branch changes nothing on the site. So far, each on the owner's word, the first three on 26 December 2026, the fourth on 27 December and the last three on 28 December:

| Version | What was new | List of files with their hashes |
|---|---|---|
| `c875dae` | The recorded round | `evidence/work-order-5/inventory.txt` |
| `936eecf` | Her voice | `evidence/her-voice/inventory.txt` |
| `6eff477` | Ten Indian languages | `evidence/ten-languages/inventory.txt` |
| `c5a9eb6` | The languages in a row on the first screen | `evidence/language-row/inventory.txt` |
| `ff410e1` | The right words for the recorded round, and the code of live play, still closed | `evidence/live-play/inventory.txt` |
| `eb4a52d` | Live play open. The files are the same | The same |
| `f7499c2` | The recorded round answers the wrong choice too. **This is the version online now** | `evidence/wrong-line/inventory.txt`. A test compares it with what is built |

After each move, every public file was compared with the approved one and matched, and live play was closed until `eb4a52d`. Dot, a second AI that didn't write the code, checked the first version. The others have been checked only by Claude, who wrote them.

Done on 26 December 2026. These are the steps, in case it has to be set up again. The free plan is enough.

1. In the Cloudflare dashboard, open **Workers & Pages**, create an application and choose to import a Git repository.
2. Let Cloudflare read the GitHub repository `puriyudha`, and only that one.
3. Enter exactly this:

| Field | Value |
|---|---|
| Name | `puriyudha` |
| Branch | `online` |
| Build command | `node scripts/build-online.ts` |
| Deploy command | `npx wrangler deploy` |
| Builds for other branches | Off |

   The page for a new project has no field for the branch, so the first build comes from `main`. Set the branch right after it, under **Settings**, **Builds**, **Production branch**. On 26 December `main` differed from the approved commit only in `README.md` and `docs/SARVAM.md`, which aren't part of the site, and the site's 28 files were the same.
4. Add no key and no other setting. Cloudflare makes an access key of its own for publishing, called `puriyudha build token`. It can change most developer services in the account, and it can be deleted there.
5. Look at the public site from outside, with the approved commit checked out:

```powershell
node scripts/check-online.ts https://puriyudha.peetadevaraj.workers.dev
```

It compares every file with the approved one, checks the headers and that live play is closed, and asks for no guess. Then play the recorded round once on a phone and once on a computer, in a private window.

## Step 2: open live play

It is open now. This is how it was done, and how to do it again. Only after your approval names a total number of requests, a number for each day and an amount.

**Approved by the owner on 28 December 2026:** 2,000 requests in total, 600 a day and ₹10. The owner knew that nobody outside had checked the spending record.

**What was checked, and by whom.** Dot found one combined fault in the spending record on 25 December 2026. Claude fixed it (`dbdc186`), and nobody else has rechecked it. On 28 December Claude attacked the limits with a simulated host that loses messages, crashes and stops questions halfway. In 400 runs Sarvam's bill never passed the approved money, requests or requests a day. The attack found one new fault: a visitor who left at a busy moment, while Sarvam was overloaded, could close live play for everybody. That is what the 12 seconds above are for. All of it is in `test/online-attack.test.ts`.

**What happened right after opening.** Claude tested the public site with about 75 real questions on 28 December 2026: two rounds in the browser, all twelve cards, ten languages, 28 wrong requests, six questions at once, and 14 visitors who left while she was thinking. The spending record worked on Cloudflare and nothing had to be fixed. See [the report](../evidence/live-online-1/REPORT.md).

1. Look at the data settings of your Sarvam account.
2. In Cloudflare, open the Worker's **Settings**, then **Variables and Secrets**. Add `SARVAM_API_KEY` with the type **Secret**. Type it there yourself and press **Deploy**. It must never be in a file, a chat or the build settings.
3. The other five values go into `wrangler.jsonc`, and `online` moves to that commit, so that git shows what was approved and when. For example:

```json
"ONLINE_OPENING": "2026-12-27",
"APPROVED_ONLINE_ATTEMPTS": "2000",
"APPROVED_ONLINE_ATTEMPTS_PER_DAY": "600",
"APPROVED_ONLINE_BUDGET_INR": "10",
"ONLINE_DATA_SETTINGS_CHECKED": "2026-12-27"
```

**To close it at once,** delete the secret in the same place and press **Deploy**. The next line anybody sends is refused.

## What it can't do

- **It doesn't stop a determined person from using up the day's limit.** Somebody with many addresses can do that. They can't get past the limit. Then the recorded round is what is left for that day.
- The number for one visitor is kept in memory and starts again when Cloudflare lets the counter rest. The totals and the day's count are on disk.
- An age can't be checked. The page only asks.
- Whoever has your Cloudflare or GitHub account can change the limits. Deleting or renaming the Worker or the class `SpendingCounter` starts the count at zero.
- The day's limit, the totals and an overloaded Sarvam have been tested only with a stand-in, never on Cloudflare.
