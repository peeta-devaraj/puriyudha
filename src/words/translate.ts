// Everything about asking Sarvam for a translation. A request holds texts of the game itself
// and the language. Nothing a player typed can get here: see catalogue.ts for the texts.
import { CHAT_ENDPOINT, CHAT_MAX_TOKENS_OUT, CHAT_MODEL, TEXTS_PER_QUESTION, TRANSLATE_ENDPOINT } from "../settings.ts";
import type { Language } from "../core/languages.ts";
import { isRetryable, isSeatBudgetExhausted, parseJson, ProviderError, realSleep, retryDelay, safeRequestId, sendOnce } from "../sarvam/transport.ts";
import type { CallOptions, ProviderErrorDetails, ProviderErrorKind } from "../sarvam/transport.ts";
import { NOTES } from "./catalogue.ts";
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

// ---- One sentence of the story ----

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

const instructions = ({ english }: Language, names: readonly string[]) => `You translate the texts of a small learning game from English into ${english}, for students in India.

The game: the player explains an idea from computing without saying its name. She, a talking doll, listens and guesses which idea it is. "She" and "her" always mean the doll, who is a woman. The card is the idea the player has to explain. A line is one sentence the player tells her. A round is one game.

How to write:
- Everyday spoken ${english}, short and friendly. Not literary, not official.
- Common English words that students use every day may stay, written in ${english} letters.
- Buttons, labels and headings stay as short as the English.
- Speak to the player politely.

What must not change:
- Everything in {curly brackets}: copy it exactly, once each. It is replaced by a word later.
- These names, in English letters: ${names.join(", ")}, Sarvam, Prism, Cloudflare, Puriyudha.
- Digits, and what the sentence claims. Don't add, leave out or soften anything.

You get a JSON object. Each number has a text, and sometimes a note that says what the text is for. Answer with a JSON object that has the same numbers, each with the translation of its text only.`;

const sizeOf = (texts: readonly Text[]) => texts.reduce((sum, { english }) => sum + [...english].length, 0);
export const mostTokensOut = (texts: readonly Text[]): number => 400 + 3 * sizeOf(texts); // far more than ten Indian scripts need

// As many texts in one question as there is surely room for in the answer.
export function inQuestions(texts: readonly Text[]): Text[][] {
  const questions: Text[][] = [];
  for (const text of texts) {
    const last = questions.at(-1);
    if (last && last.length < TEXTS_PER_QUESTION && mostTokensOut([...last, text]) <= CHAT_MAX_TOKENS_OUT) last.push(text);
    else questions.push([text]);
  }
  return questions;
}

export function buildChatRequest(texts: readonly Text[], language: Language, names: readonly string[]): string {
  const numbers = texts.map((_, i) => String(i + 1));
  const asked = Object.fromEntries(texts.map(({ english }, i) => [numbers[i], { text: english, ...(Object.hasOwn(NOTES, english) ? { note: NOTES[english] } : {}) }]));
  const schema = { type: "object", properties: Object.fromEntries(numbers.map((number) => [number, { type: "string" }])), required: numbers, additionalProperties: false };
  return JSON.stringify({
    model: CHAT_MODEL,
    messages: [{ role: "system", content: instructions(language, names) }, { role: "user", content: JSON.stringify(asked) }],
    temperature: 0.2,
    reasoning_effort: null, // it would be billed as output
    max_tokens: mostTokensOut(texts),
    response_format: { type: "json_schema", json_schema: { name: "translations", strict: true, schema } },
  });
}

export type ChatResult = { texts: (string | null)[]; tokens: { in: number; out: number } };
export async function translateTexts(body: string, count: number, options: CallOptions): Promise<ChatResult> {
  const json = (await post(CHAT_ENDPOINT, body, options)) as { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | undefined;
  const choice = json?.choices?.[0];
  if (typeof choice?.message?.content !== "string") throw unreadable("there is no answer");
  if (choice.finish_reason === "length") throw unreadable("the answer was cut off");
  const answer = parseJson(choice.message.content) as Record<string, unknown> | null | undefined;
  if (answer === null || typeof answer !== "object") throw unreadable("the answer is not a list of translations");
  const texts = Array.from({ length: count }, (_, i) => (typeof answer[String(i + 1)] === "string" ? (answer[String(i + 1)] as string).trim() : null));
  return { texts, tokens: { in: json?.usage?.prompt_tokens ?? 0, out: json?.usage?.completion_tokens ?? 0 } };
}
