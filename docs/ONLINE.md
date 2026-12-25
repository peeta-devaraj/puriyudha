# The game on the internet

**Not online yet.** This describes what is built and what the owner has to do. Putting it online and opening live play are two separate decisions.

## What visitors get

| State | What works |
|---|---|
| Online, live play closed | The page, the recorded round, the self-check, the four examples. Nothing goes to Sarvam. **This is how the committed settings leave it** |
| Online, live play open | The same, plus rounds of their own, typed, until a limit is reached |

Before the first line of their own, visitors see what happens to it. They go on with "I'm 18 or over and I agree" or watch the recorded round instead. The answer is asked again each time the page is opened, because nothing is saved in the browser. The microphone isn't offered.

## How it is built

| Part | Job |
|---|---|
| Cloudflare's file server | Serves the page. It needs no code of ours, so the recorded round works even if the rest is down |
| `src/online/site.ts`, a Worker | Answers `/api/open` and `/api/believe`. Holds the key |
| `src/online/counter.ts`, one Durable Object | The spending record. There is one for the whole world, and it takes one message at a time |

The rules for answering are the ones used on this computer (`src/web/answers.ts`), and Sarvam gets the same request, byte for byte. Nothing has to be installed on this computer: Cloudflare builds from GitHub. The free plan covers all of it.

## The limits

| Limit | Value | Where |
|---|---|---|
| Money in total | What you approve, at most ₹10 | `APPROVED_ONLINE_BUDGET_INR` |
| Requests in total, retries included | What you approve, at most 3,000 | `APPROVED_ONLINE_ATTEMPTS` |
| Requests in a day, by the clock in India | What you approve | `APPROVED_ONLINE_ATTEMPTS_PER_DAY` |
| Requests in a minute, everybody together | 30 | `src/settings.ts` |
| One visitor | 2 at once, 20 a minute, 120 an hour | `src/settings.ts` |

The totals count over every opening and never go back to zero. This record is separate from the one on this computer, so its limits come on top of those.

**The rupees are an estimate, as everywhere in this project.** They are worked out from request sizes and list prices, and a request is refused if its largest expected cost doesn't fit. Sarvam has no such cap.

## What closes live play

| What happened | Until |
|---|---|
| The day's limit is reached | Midnight in India |
| A total is reached | You approve a higher total |
| Sarvam refuses the key, or there is no credit | You give a new `ONLINE_OPENING` |
| A reply cost more than was set aside for it | You give a new `ONLINE_OPENING` |
| A request has had no outcome for 30 seconds | You give a new `ONLINE_OPENING`, or the outcome arrives after all. The full amount stays counted |
| The spending record can't be reached or read | It works again. Nothing is sent without it |

Before you reopen it, compare the usage in your Sarvam account with what you approved. The recorded round goes on in every case.

## What is kept, and where

| Who | What |
|---|---|
| This game | For each request the time, the amount and the outcome. Never a line, a card or an address |
| This game, in memory only | The visitor's address for up to an hour, for the limits above |
| Cloudflare | It sees addresses, as every host does. Our own logs are switched off |
| Sarvam | The lines. What it keeps depends on your account's data settings |

## Step 1: online, with live play closed

You need a Cloudflare account. The free plan is enough.

1. In the Cloudflare dashboard, open **Workers & Pages**, create an application and choose to import a Git repository.
2. Let Cloudflare read the GitHub repository `puriyudha`, and only that one.
3. Enter exactly this:

| Field | Value |
|---|---|
| Name | `puriyudha` |
| Branch | `main`, once this work is merged there |
| Build command | `node scripts/build-online.ts` |
| Deploy command | `npx wrangler deploy` |
| Builds for other branches | Off |

4. Open the address it shows. The page has to say that live play is closed, and the recorded round has to play.

From then on every push to that branch goes online by itself.

## Step 2: open live play

Only after your approval names a total number of requests, a number for each day and an amount.

1. Look at the data settings of your Sarvam account.
2. In Cloudflare, open the Worker's **Settings**, then **Variables and Secrets**. Add `SARVAM_API_KEY` with the type **Secret**. Type it there yourself and press **Deploy**. It must never be in a file, a chat or the build settings.
3. The other five values go into `wrangler.jsonc` and are pushed, so that git shows what was approved and when. For example:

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
- **It has only been tested with a stand-in for Cloudflare on this computer.** The first real run is step 1.
