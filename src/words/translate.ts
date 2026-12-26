// Everything about asking Sarvam for a translation. A request holds texts of the game itself
// and the language. Nothing a player typed can get here: see catalogue.ts for the texts.
import { CHAT_ENDPOINT, CHAT_MAX_TOKENS_OUT, CHAT_MODEL, TEXTS_PER_QUESTION, TRANSLATE_ENDPOINT } from "../settings.ts";
import type { Language } from "../core/languages.ts";
import { isRetryable, isSeatBudgetExhausted, parseJson, ProviderError, realSleep, retryDelay, safeRequestId, sendOnce } from "../sarvam/transport.ts";
import type { CallOptions, ProviderErrorDetails, ProviderErrorKind } from "../sarvam/transport.ts";
import { noteOn } from "./catalogue.ts";
import type { Text } from "./catalogue.ts";

export class TranslationError extends ProviderError {
  constructor(kind: ProviderErrorKind, details: ProviderErrorDetails = {}) {
    super("Translation", kind, details);
    this.name = "TranslationError";
  }
}
const unreadable = (reason: string) => new TranslationError("invalid_response", { status: 200, reason });

async function post(url: string, body: string, options: CallOptions): Promise<unknown> {
  const { sleep = realSleep, random = Math.random } = options;
  for (let attempt = 1; ; attempt++) {
    await options.beforeAttempt(attempt);
    const reply = await sendOnce({ url, headers: { "content-type": "application/json" }, body }, options, (kind) => new TranslationError(kind));
    const json = parseJson(reply.text);
    if (reply.status === 200) return json;
    if (!isRetryable(attempt, reply)) {
      throw new TranslationError("http", { status: reply.status, requestId: safeRequestId(reply, json, body, options.key), seatBudgetExhausted: isSeatBudgetExhausted(reply) });
    }
    await sleep(retryDelay(reply.retryAfter, random));
  }
}

// ---- One sentence that means the same anywhere ----

export const buildTranslateRequest = ({ english, isHers }: Text, language: Language, model: string): string =>
  JSON.stringify({
    input: english,
    source_language_code: "en-IN",
    target_language_code: language.code,
    model,
    mode: model === "mayura:v1" ? "modern-colloquial" : "formal", // the only one the other model has
    ...(isHers ? { speaker_gender: "Female" } : {}),
  });

export async function translateSentence(body: string, options: CallOptions): Promise<string> {
  const text = (((await post(TRANSLATE_ENDPOINT, body, options)) ?? {}) as { translated_text?: unknown }).translated_text;
  if (typeof text !== "string") throw unreadable("there is no translation");
  return text.trim();
}

// ---- Many short texts at once, each with what it is for ----

// "You" for a person one is polite to. Without it, some answers were polite and some were not.
const POLITE: Readonly<Record<string, string>> = { hi: "आप", bn: "আপনি", ta: "நீங்கள்", te: "మీరు", mr: "तुम्ही", gu: "તમે", kn: "ನೀವು", ml: "നിങ്ങൾ", pa: "ਤੁਸੀਂ", or: "ଆପଣ" };

const instructions = ({ id, name, english }: Language, names: readonly string[]) => `You translate the texts of a small learning game from English into ${english} (${name}), for students in India.

The game: the player explains an idea from computing without saying its name. She, a talking doll, listens and guesses which idea it is. "She" and "her" always mean the doll, who is a woman. The card is the idea the player has to explain. A line is one sentence the player tells her. A round is one game. A point is a fact about the idea. The player marks their own explanation, but gets no grades.

How to write:
- Write in the ${english} alphabet, as in ${name}. Never spell ${english} in English letters.
- Card, round and point: always the English word, spelled in ${english} letters. A line is one sentence that was said, unless the note speaks of a chart.
- Computing words such as model, data, pattern, function, call, base case, false positive, class, item and memory: the English word, spelled in ${english} letters, as students say it. Don't translate it word by word.
- Simple, modern ${english}, short and friendly, as a good app for students writes it. Not literary, not official, and no spoken shortenings. Say it as a ${english} speaker would, not word by word.
- Buttons, labels and headings stay as short as the English.
- Always say ${POLITE[id]} to the player and use the verb forms that go with it, on buttons too. The player may be a man or a woman, so choose words that fit both.

What must not change:
- Everything in {curly brackets}: copy it exactly, once each. It is replaced by a word later.
- These names stay in English letters, also in the middle of a sentence: ${names.join(", ")}, Sarvam, Prism, Claude, Cloudflare, Puriyudha, AI.
- Numbers, in the digits 0 to 9, and what the sentence claims. Don't add, leave out or soften anything.

You get a list. Each entry has a number and a text, and sometimes a note that says what the text is for. Answer with a list that has one entry for each of them, in the same order: the same number, the same English text copied exactly, and its translation. Translate the text only, not the note.`;

const sizeOf = (texts: readonly Text[]) => texts.reduce((sum, { english }) => sum + [...english].length, 0);
export const mostTokensOut = (texts: readonly Text[]): number => 600 + 7 * sizeOf(texts); // the translations and the English beside them. With 4, Telugu and Bengali were cut off

// As many texts in one question as there is surely room for in the answer.
export function inQuestions(texts: readonly Text[], most = TEXTS_PER_QUESTION): Text[][] {
  const questions: Text[][] = [];
  for (const text of texts) {
    const last = questions.at(-1);
    if (last && last.length < most && mostTokensOut([...last, text]) <= CHAT_MAX_TOKENS_OUT) last.push(text);
    else questions.push([text]);
  }
  return questions;
}

// What was wrong with an earlier answer is said, or the same answer comes again.
export type Refused = ReadonlyMap<string, string>;
export function buildChatRequest(texts: readonly Text[], language: Language, names: readonly string[], refused: Refused = new Map()): string {
  const again = ({ english }: Text) => (refused.has(english) ? `Your last answer to this one could not be used, because ${refused.get(english)}` : undefined);
  const asked = texts.map((text, i) => ({ number: i + 1, text: text.english, note: [noteOn(text, language.id), again(text)].filter((note) => note !== undefined).join(". ") || undefined }));
  const entry = { type: "object", properties: { number: { type: "integer" }, english: { type: "string" }, translation: { type: "string" } }, required: ["number", "english", "translation"], additionalProperties: false };
  const schema = { type: "object", properties: { translations: { type: "array", items: entry } }, required: ["translations"], additionalProperties: false };
  return JSON.stringify({
    model: CHAT_MODEL,
    messages: [{ role: "system", content: instructions(language, names) }, { role: "user", content: JSON.stringify(asked) }],
    temperature: 0.2,
    reasoning_effort: null, // it would be billed as output
    max_tokens: mostTokensOut(texts),
    response_format: { type: "json_schema", json_schema: { name: "translations", strict: true, schema } },
  });
}

// It once left a text out and put each later translation one place too early. Every one of
// them looked fine. So a translation counts only beside a copy of its own English text.
const plain = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
export type ChatResult = { texts: (string | null)[]; tokens: { in: number; out: number } };
export async function translateTexts(body: string, texts: readonly Text[], options: CallOptions): Promise<ChatResult> {
  const json = (await post(CHAT_ENDPOINT, body, options)) as { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | undefined;
  const choice = json?.choices?.[0];
  if (typeof choice?.message?.content !== "string") throw unreadable("there is no answer");
  if (choice.finish_reason === "length") throw unreadable("the answer was cut off");
  const answer = parseJson(choice.message.content) as { translations?: unknown } | null | undefined;
  if (!Array.isArray(answer?.translations)) throw unreadable("the answer is not a list of translations");
  const entries = answer.translations as ({ number?: unknown; english?: unknown; translation?: unknown } | null)[];
  const find = (english: string, i: number) => entries.filter((entry) => entry?.number === i + 1 && typeof entry.english === "string" && plain(entry.english) === plain(english));
  return {
    texts: texts.map(({ english }, i) => {
      const found = find(english, i);
      return found.length === 1 && typeof found[0]!.translation === "string" ? found[0]!.translation.trim() : null;
    }),
    tokens: { in: json?.usage?.prompt_tokens ?? 0, out: json?.usage?.completion_tokens ?? 0 },
  };
}
