// The player's language. It is part of the address, "/?lang=hi", so a link opens the game in
// that language and nothing about the player is remembered. The translations were made
// beforehand and come with the page: no text is sent anywhere to be translated.
import { LANGUAGES } from "../core/languages.ts";
import type { Language } from "../core/languages.ts";
import type { Card } from "../core/types.ts";
import { t, useWords } from "../core/words.ts";
import type { Words } from "../core/words.ts";
import { $, make } from "./dom.ts";

export type Translation = { words: Words; names: Readonly<Record<string, readonly string[]>> };
let language: Language | null = null; // null is English
let names: Translation["names"] = {};

export const inEnglish = (): boolean => language === null;
// "24 December 2026", as the language writes it, with the digits every page here uses.
// Chrome doesn't know the months in Punjabi and Odia ("2026 M12 24"), so those come with the game.
export function dayOf(time: string): string {
  const write = (locale: string, month: "long" | "numeric") => new Date(time).toLocaleDateString(locale, { day: "numeric", month, year: "numeric", timeZone: "Asia/Kolkata" });
  if (!language?.months) return write(language ? `${language.id}-IN-u-nu-latn` : "en-GB", "long");
  const [day, month, year] = write("en-GB", "numeric").split("/").map(Number);
  return `${day} ${language.months.split(" ")[month - 1]} ${year}`;
}
export function languagesToExplainIn(): (string | HTMLElement)[] {
  const { id, name } = language ?? LANGUAGES.find(({ id }) => id === "ta")!;
  const node = make("span", name);
  node.lang = id;
  const [before, after] = t("in English, {language} or both").split("{language}");
  return [before, node, after ?? ""];
}

// The idea's English name in the letters of the language, or in Tamil, which is hers.
export function spelled(card: Card): HTMLElement {
  const here = names[card.id]?.[0];
  const node = make("span", here ?? card.name_ta, "tamil");
  node.lang = here ? language!.id : "ta";
  return node;
}
// Writing the name in other letters is still saying it.
export const withNames = (deck: readonly Card[]): Card[] => deck.map((card) => ({ ...card, variants: [...card.variants, ...(names[card.id] ?? [])] }));

export async function chooseLanguage(ready: readonly string[]): Promise<void> {
  const wanted = LANGUAGES.find(({ id }) => id === new URLSearchParams(location.search).get("lang") && ready.includes(id));
  if (wanted) {
    try {
      const response = await fetch(`/words/${wanted.id}.json`);
      if (!response.ok) throw new Error("no translation");
      const translation: Translation = await response.json();
      useWords(translation.words);
      [language, names] = [wanted, translation.names];
      document.documentElement.lang = wanted.id;
    } catch {
      // The page stays in English, which is all there.
    }
  }
  for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.textContent!);
  for (const node of document.querySelectorAll("[data-label]")) node.setAttribute("aria-label", t(node.getAttribute("aria-label")!));

  $("language").hidden = ready.length === 0;
  $("translated").hidden = language === null;
  $("language-now").textContent = language?.name ?? "English";
  $("language-list").replaceChildren(
    ...[{ id: "en", name: "English" }, ...LANGUAGES.filter(({ id }) => ready.includes(id))].map(({ id, name }) => {
      const link = make("a", name) as HTMLAnchorElement;
      link.href = id === "en" ? "/" : `/?lang=${id}`;
      link.lang = link.hreflang = id;
      if (id === (language?.id ?? "en")) link.setAttribute("aria-current", "true");
      const item = make("li");
      item.append(link);
      return item;
    }),
  );
}
