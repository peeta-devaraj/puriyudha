// The 16 clips, the 24 transcriptions and the 12 takes she decides on.
import { CLIPS_PER_RECORDING, SPEECH_CONCEPTS } from "../settings.ts";
import { findForbidden, findNames } from "../core/guard.ts";
import { splitLine, tidyLine } from "../core/lines.ts";
import type { Card, Language } from "../core/types.ts";
import type { HearMode } from "./saaras.ts";

// The concept stays on this computer. It names the file and scores the answer.
export type ClipSlot = { concept: string; language: Language; number: number; name: string };
export type HearJob = { slot: ClipSlot; mode: HearMode };
export type Take = { concept: string; language: Language; mode: HearMode };

const LANGUAGES: readonly Language[] = ["ta-en", "en"];
const MODES: Record<Language, readonly HearMode[]> = { "ta-en": ["codemix", "translate"], en: ["transcribe"] };
const NUMBERS = Array.from({ length: CLIPS_PER_RECORDING }, (_, i) => i + 1);

export const clipSlots = (): ClipSlot[] =>
  SPEECH_CONCEPTS.flatMap((concept) =>
    LANGUAGES.flatMap((language) =>
      NUMBERS.map((number) => ({ concept, language, number, name: `${concept}.${language}.${number}` })),
    ),
  );

// Both Tamil-English modes get the same clip, one after the other.
export const hearJobs = (): HearJob[] =>
  clipSlots().flatMap((slot) => MODES[slot.language].map((mode) => ({ slot, mode })));

export const takes = (): Take[] =>
  SPEECH_CONCEPTS.flatMap((concept) =>
    LANGUAGES.flatMap((language) => MODES[language].map((mode) => ({ concept, language, mode }))),
  );

export const takeLabel = (take: Take) => `${take.concept} | ${take.language} | ${take.mode}`;

// A translation can turn a description into a concept's own name, which the speaker
// never said. Any name in the deck is masked, so this does not depend on the card.
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function maskNames(translated: string, said: string, deck: readonly Card[]): string | null {
  let text = translated;
  for (const card of deck) {
    if (findNames(text, card).length === 0 || findNames(said, card).length > 0) continue;
    for (const name of [card.name_en, card.name_ta, ...card.variants]) {
      const words = name.split(/[\s-]+/).map(escape).join("[\\s-]*");
      text = text.replace(new RegExp(`(?<![\\p{L}\\p{M}])${words}[\\p{L}\\p{M}]*`, "giu"), "[term]");
    }
    if (findNames(text, card).length > 0) return null; // still named: do not send it
  }
  return text;
}

export type TakeLines = { lines: string[]; dropped: number; silent: number };

// What she hears of one take. `said` is what the speaker said, clip by clip. For a
// translation that is the code-mixed transcript: nobody is stopped for a word that
// only the translator used.
export function linesOfTake(take: Take, texts: readonly string[], said: readonly string[], deck: readonly Card[]): TakeLines {
  const card = deck.find((c) => c.id === take.concept);
  if (!card) throw new Error("Unknown concept");
  const result: TakeLines = { lines: [], dropped: 0, silent: 0 };
  texts.forEach((text, i) => {
    if (tidyLine(text) === "") {
      result.silent++;
      return;
    }
    const allowed = findForbidden(tidyLine(said[i]), card).length === 0;
    const heard = allowed && take.mode === "translate" ? maskNames(text, said[i], deck) : text;
    if (!allowed || heard === null) result.dropped++;
    else result.lines.push(...splitLine(heard));
  });
  return result;
}
