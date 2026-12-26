// Sarvam's translators, pretended, for the tests and the Chrome check. The words mean nothing:
// they are letters of the right language, a little longer than the English.
import { LANGUAGES } from "../src/core/languages.ts";
import type { Language } from "../src/core/languages.ts";
import { KEPT } from "../src/words/catalogue.ts";

const LETTERS: Record<string, string> = {
  Devanagari: "कसरीनामितोलवे", Bengali: "কসরীনামিতোলবে", Tamil: "கசரீனாமிதோலவே", Telugu: "కసరీనామితోలవే", Gujarati: "કસરીનામિતોલવે",
  Kannada: "ಕಸರೀನಾಮಿತೋಲವೇ", Malayalam: "കസരീനാമിതോലവേ", Gurmukhi: "ਕਸਰੀਨਾਮਿਤੋਲਵੇ", Oriya: "କସରୀନାମିତୋଲବେ",
};
// Every word becomes other letters, 1.2 times as many. What has to stay in English letters stays.
const WORD = new RegExp(`(\\{[^}]*\\}|\\b(?:${KEPT.join("|")})\\b)|[\\p{L}'’]+`, "giu");
export const pretend = (english: string, { script }: Language): string =>
  english.replace(WORD, (word, stays) => (stays ? word : LETTERS[script].repeat(5).slice(0, Math.ceil(word.length * 1.2))));

// Sarvam's two ways to translate, pretended.
export function pretendTranslator(): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/translate")) {
      const language = LANGUAGES.find(({ code }) => code === body.target_language_code)!;
      return Response.json({ request_id: "pretend", translated_text: pretend(body.input, language), source_language_code: "en-IN" });
    }
    const language = LANGUAGES.find(({ english }) => body.messages[0].content.includes(`from English into ${english} (`))!;
    const asked = JSON.parse(body.messages[1].content) as { number: number; text: string }[];
    const translations = asked.map(({ number, text }) => ({ number, english: text, translation: pretend(text, language) }));
    return Response.json({ choices: [{ message: { content: JSON.stringify({ translations }) }, finish_reason: "stop" }], usage: { prompt_tokens: 1_000, completion_tokens: 500 } });
  }) as unknown as typeof fetch;
}
