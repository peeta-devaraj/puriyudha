// Lets Sarvam translate the game's own texts, once. With no options it prints the plan and sends nothing.
//   node scripts/languages.ts                                       dry run: texts, cost, which languages are complete
//   node scripts/languages.ts --live --try                          two sentences with both translation models, to choose from
//   node scripts/languages.ts --live --model mayura:v1              every text that is still missing, language by language
//   node scripts/languages.ts --live --model mayura:v1 --only hi,ta the same for some languages
// Live needs SARVAM_API_KEY and LANGUAGES_BUDGET_INR. It sends the game's texts and nothing else.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDeck } from "../src/core/deck.ts";
import { LANGUAGES } from "../src/core/languages.ts";
import type { Language } from "../src/core/languages.ts";
import type { Environment } from "../src/runner/gate.ts";
import { takeLock } from "../src/runner/ledger.ts";
import { LedgerDamaged, LimitReached } from "../src/runner/limits.ts";
import { ProviderError, realSleep } from "../src/sarvam/transport.ts";
import type { CallOptions } from "../src/sarvam/transport.ts";
import { CHAT_MODEL, CHAT_PRICE_INR_PER_MILLION_TOKENS, LANGUAGES_MAX_ATTEMPTS, LANGUAGES_MAX_BUDGET_INR, LOCAL_LIMIT_NOTE, MAX_ERRORS_IN_A_ROW, MICRO_INR, RESERVE_MARGIN, STOP_STATUSES, TEXTS_PER_QUESTION, TRANSLATE_GAP_MS, TRANSLATE_MODELS, TRANSLATE_TIMEOUT_MS } from "../src/settings.ts";
import { speakMicroInr } from "../src/speech/her-voice.ts";
import { CLIENT_FILES } from "../src/web/handler.ts";
import { everyText, losesName, problemWith } from "../src/words/catalogue.ts";
import type { Text } from "../src/words/catalogue.ts";
import { countWords, readLanguage, reserveWords, spentOnWords, translations, wordPaths } from "../src/words/store.ts";
import type { LanguageFile } from "../src/words/store.ts";
import { buildChatRequest, buildTranslateRequest, inQuestions, mostTokensOut, translateSentence, translateTexts } from "../src/words/translate.ts";

export type LanguageDependencies = {
  root: string;
  env: Environment;
  fetchImpl: typeof fetch;
  source: "live" | "fake"; // goes into every file, so a test can never pass for real translations
  print: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};
const AT_ONCE = 4; // questions to 105B that may be open together. Each takes a while
const TRIES = [TEXTS_PER_QUESTION, 5, 2, 1]; // texts in one question, the first time and each time after. One bad text spoils fewer others
const SAMPLES = { languages: ["hi", "ta"], texts: ["No, wait. Is it {name}?", "She sounds sure, and she's wrong. Splitting a problem up is just as true of recursion. Which line would tell the two apart?"] };

const rupees = (microInr: number) => `₹${(microInr / MICRO_INR).toFixed(2)}`;
const { in: priceIn, out: priceOut } = CHAT_PRICE_INR_PER_MILLION_TOKENS;
// A price per million tokens is the same number as millionths of a rupee per token. A token is at least one byte.
const chatMicroInr = (body: string, texts: readonly Text[]) => Math.ceil((Buffer.byteLength(body) * priceIn + mostTokensOut(texts) * priceOut) * RESERVE_MARGIN);
const lengthOf = (texts: readonly Text[]) => texts.reduce((sum, { english }) => sum + [...english].length, 0);

export async function main(argv: readonly string[], deps: LanguageDependencies): Promise<number> {
  const { root, env, print, now = Date.now, sleep = realSleep } = deps;
  const refuse = (problems: readonly string[]) => {
    print("Refused. Nothing was sent.");
    for (const problem of problems) print(`  - ${problem}`);
    return 2;
  };
  let flags: { live?: boolean; try?: boolean; model?: string; only?: string };
  try {
    flags = parseArgs({ args: [...argv], options: { live: { type: "boolean" }, try: { type: "boolean" }, model: { type: "string" }, only: { type: "string" } } }).values;
    if (flags.live ? Boolean(flags.try) === (flags.model !== undefined) : flags.try || flags.model !== undefined) throw new Error("mixed");
  } catch {
    print("Use nothing for a dry run, --live --try, or --live --model and one of the models.");
    return 2;
  }
  const only = flags.only?.split(",");
  if (only?.some((id) => !LANGUAGES.some((language) => language.id === id))) return refuse([`--only takes ${LANGUAGES.map(({ id }) => id).join(", ")}`]);
  const chosen = LANGUAGES.filter(({ id }) => !only || only.includes(id));

  const paths = wordPaths(root);
  const deck = parseDeck(JSON.parse(readFileSync(join(root, "src", "decks", "cs-ml.json"), "utf8")));
  const names = deck.map(({ name_en }) => name_en);
  const texts = everyText(root, deck, CLIENT_FILES);
  const isForTranslate = ({ isSaid }: Text) => isSaid;
  const [said, rest] = [texts.filter(isForTranslate), texts.filter((text) => !isForTranslate(text))];
  const missingIn = ({ id, script }: Language) => {
    const words = readLanguage(root, id)?.words ?? {};
    return texts.filter(({ english }) => !Object.hasOwn(words, english) || problemWith(english, words[english].text, script) !== null);
  };
  const setAside = (language: Language, some: readonly Text[]) =>
    some.filter(isForTranslate).reduce((sum, { english }) => sum + speakMicroInr(english), 0) +
    inQuestions(some.filter((text) => !isForTranslate(text))).reduce((sum, group) => sum + chatMicroInr(buildChatRequest(group, language, names), group), 0);

  if (!flags.live) {
    print("DRY RUN of the translations. Nothing is sent and no key is read.");
    print(`Texts of the game: ${texts.length}, ${lengthOf(texts)} characters. Sent: these texts and the language. Never a player's words.`);
    print(`The recorded explanation, for Sarvam's translation model: ${said.length} texts, ${lengthOf(said)} characters. In ${chosen.length} languages: ${rupees(chosen.length * said.reduce((sum, { english }) => sum + speakMicroInr(english), 0))} set aside.`);
    print(`Everything else, for ${CHAT_MODEL}: ${rest.length} texts, ${lengthOf(rest)} characters, ${inQuestions(rest).length} questions a language. In ${chosen.length} languages: ${rupees(chosen.reduce((sum, language) => sum + setAside(language, rest), 0))} set aside, until Sarvam says how many tokens it took. That will be far less.`);
    print(`The most that can be approved: ${LANGUAGES_MAX_ATTEMPTS} attempts and ${rupees(LANGUAGES_MAX_BUDGET_INR * MICRO_INR)} in total, retries included. ${LOCAL_LIMIT_NOTE}`);
    for (const language of chosen) print(`  ${language.english}: ${texts.length - missingIn(language).length} of ${texts.length} translated`);
    print(`Languages ready for the game: ${translations(root, deck, CLIENT_FILES).size} of ${LANGUAGES.length}`);
    try {
      const spent = spentOnWords(root);
      print(`Used so far: ${spent.attempts} attempts, ${rupees(spent.microInr)}`);
      return 0;
    } catch (error) {
      print(`${(error as Error).message}. Live mode will refuse to start.`);
      return 1;
    }
  }

  const problems: string[] = [];
  const key = env.SARVAM_API_KEY ?? "";
  if (!/^[\x21-\x7e]+$/.test(key)) problems.push("SARVAM_API_KEY is not set, or contains spaces");
  const approved = env.LANGUAGES_BUDGET_INR ?? "";
  const budget = /^\d+(\.\d+)?$/.test(approved) ? Number(approved) : 0;
  if (!(budget > 0 && budget <= LANGUAGES_MAX_BUDGET_INR)) problems.push(`LANGUAGES_BUDGET_INR must be above 0 and no more than ${LANGUAGES_MAX_BUDGET_INR}`);
  if (flags.model !== undefined && !TRANSLATE_MODELS.includes(flags.model)) problems.push(`The model must be one of ${TRANSLATE_MODELS.join(", ")}`);
  if (problems.length > 0) return refuse(problems);

  const release = takeLock(paths.lock, now());
  if (release === null) return refuse(["Another run is in progress. If you are sure it is not, delete receipts/run.lock"]);
  try {
    const limits = { attempts: LANGUAGES_MAX_ATTEMPTS, budgetMicroInr: Math.floor(budget * MICRO_INR) };
    print(`Used before: ${rupees(spentOnWords(root).microInr)} of ${rupees(limits.budgetMicroInr)}.`);
    const tokens = { in: 0, out: 0 };
    let [failedInARow, nextStart] = [0, -Infinity];
    let stopped: string | null = null;

    // One request. Whatever goes wrong with it is counted here, and says whether to go on.
    const ask = async (attempt: { language: string; model: string; texts: number; micro_inr: number }, send: (options: CallOptions, latest: () => number) => Promise<void>): Promise<void> => {
      if (existsSync(paths.stop)) stopped = "asked to";
      if (stopped) return;
      const start = Math.max(now(), nextStart);
      nextStart = start + TRANSLATE_GAP_MS;
      await sleep(start - now());
      if (stopped) return;
      let latest = 0;
      try {
        await send({ fetchImpl: deps.fetchImpl, key, timeoutMs: deps.timeoutMs ?? TRANSLATE_TIMEOUT_MS, sleep, beforeAttempt: () => void (latest = reserveWords(root, limits, attempt, now())) }, () => latest);
        failedInARow = 0;
      } catch (error) {
        if (error instanceof LimitReached || error instanceof LedgerDamaged) stopped = error.message;
        else if (!(error instanceof ProviderError)) throw error;
        else {
          print(`  ${attempt.language}: no answer from ${attempt.model}. ${error.message}`);
          failedInARow++;
          if (error.seatBudgetExhausted || STOP_STATUSES.includes(error.status ?? 0)) stopped = "Sarvam refused the request, so the next would fail too";
          else if (failedInARow >= MAX_ERRORS_IN_A_ROW) stopped = `${failedInARow} failures in a row`;
        }
      }
    };
    const inParallel = async <T>(jobs: readonly T[], work: (job: T) => Promise<void>) => {
      const queue = [...jobs];
      await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length > 0 && !stopped) await work(queue.shift()!); }));
    };
    const sentence = (language: Language, text: Text, model: string, use: (translated: string) => void) =>
      ask({ language: language.id, model, texts: 1, micro_inr: speakMicroInr(text.english) }, async (options) => use(await translateSentence(buildTranslateRequest(text, language, model), options)));

    if (flags.try) {
      const samples: { language: string; model: string; english: string; translated: string; problem: string | null }[] = [];
      const jobs = LANGUAGES.filter(({ id }) => SAMPLES.languages.includes(id)).flatMap((language) => TRANSLATE_MODELS.flatMap((model) => texts.filter(({ english }) => SAMPLES.texts.includes(english)).map((text) => ({ language, model, text }))));
      for (const { language, model, text } of jobs) {
        await sentence(language, text, model, (translated) => {
          samples.push({ language: language.id, model, english: text.english, translated, problem: problemWith(text.english, translated, language.script) });
          print(`  ${language.english}, ${model}: ${translated}`);
        });
      }
      mkdirSync(dirname(paths.samples), { recursive: true });
      writeFileSync(paths.samples, `${JSON.stringify(samples, null, 1)}\n`);
      if (stopped) print(`Stopped: ${stopped}.`);
      print(`${samples.length} of ${jobs.length} samples made. Used in total: ${rupees(spentOnWords(root).microInr)} set aside.`);
      return samples.length === jobs.length ? 0 : 1;
    }

    // One language after the other, so that running out of money leaves whole languages behind.
    for (const language of chosen) {
      if (stopped) break;
      const kept: LanguageFile = readLanguage(root, language.id) ?? { note: "", language: language.english, source: deps.source, words: {} };
      kept.note = "The game's own texts, translated by Sarvam's models. Those marked claude were corrected by Claude. Made by scripts/languages.ts. Nobody who speaks the language has checked them, unless it says so here.";
      kept.source = deps.source;
      for (const english of Object.keys(kept.words)) if (!texts.some((text) => text.english === english)) delete kept.words[english]; // the game says it differently now
      const refused = new Map<string, string>();
      const keep = (english: string, translated: string | null, by: string) => {
        const problem = translated === null ? "it was left out" : by === CHAT_MODEL && losesName(english, translated) ? "a name that stays in English letters was changed" : problemWith(english, translated, language.script);
        if (problem !== null) {
          refused.set(english, problem);
          return print(`  ${language.id}: not used, ${problem}: ${english}`);
        }
        kept.words[english] = { text: translated!, by };
      };
      const save = () => { // after every answer, so nothing that was paid for is lost
        mkdirSync(paths.folder, { recursive: true });
        writeFileSync(paths.file(language.id), `${JSON.stringify(kept, null, 1)}\n`);
      };
      await inParallel(missingIn(language).filter(isForTranslate), (text) => sentence(language, text, flags.model!, (translated) => { keep(text.english, translated, flags.model!); save(); }));
      // Then everything that is still missing, also a sentence the first model got wrong.
      for (const most of TRIES) {
        if (stopped) break;
        await inParallel(inQuestions(missingIn(language), most), async (group) => {
          const body = buildChatRequest(group, language, names, refused);
          await ask({ language: language.id, model: CHAT_MODEL, texts: group.length, micro_inr: chatMicroInr(body, group) }, async (options, latest) => {
            const answer = await translateTexts(body, group, options);
            countWords(root, latest(), answer.tokens, now());
            tokens.in += answer.tokens.in;
            tokens.out += answer.tokens.out;
            group.forEach(({ english }, i) => keep(english, answer.texts[i], CHAT_MODEL));
            save();
          });
        });
      }
      const missing = missingIn(language).length;
      print(`${language.english}: ${texts.length - missing} of ${texts.length}${missing === 0 ? ", complete" : ""}`);
    }
    if (stopped) print(`Stopped: ${stopped}.`);
    const spent = spentOnWords(root);
    print(`Used in total: ${spent.attempts} attempts, ${rupees(spent.microInr)} set aside. ${CHAT_MODEL} itself counted ${tokens.in} tokens in and ${tokens.out} out this time, ${rupees(tokens.in * priceIn + tokens.out * priceOut)}.`);
    const left = chosen.filter((language) => missingIn(language).length > 0);
    if (left.length > 0) print(`Not complete: ${left.map(({ english }) => english).join(", ")}. The same command again asks only for what is missing.`);
    return left.length === 0 ? 0 : 1;
  } catch (error) {
    if (!(error instanceof LedgerDamaged)) throw error;
    return refuse([error.message]);
  } finally {
    release();
  }
}

if (import.meta.main) {
  const env = { ...process.env };
  delete process.env.SARVAM_API_KEY; // nothing started from here can inherit it
  process.exitCode = await main(process.argv.slice(2), { root: resolve(import.meta.dirname, ".."), env, fetchImpl: globalThis.fetch, source: "live", print: console.log });
}
