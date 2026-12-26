// The game's words in the language the player chose. Every English text is its own key. So
// when the English changes, its old translation is no longer found, and the English shows.
export type Words = Readonly<Record<string, string>>;
export type Parts = Readonly<Record<string, string | number>>;

let chosen: Words = {};
export const useWords = (words: Words): void => void (chosen = words);
export const fill = (text: string, parts: Parts): string => text.replace(/\{([a-z_]+)\}/g, (hole, name) => (Object.hasOwn(parts, name) ? String(parts[name]) : hole));

// The list of texts to translate is read from these calls, see src/words/catalogue.ts. So a
// call has its text in quotes, or it shows a text from the data that is on that list.
export const t = (english: string, parts: Parts = {}): string => fill(Object.hasOwn(chosen, english) ? chosen[english] : english, parts);
export const inARow = (parts: readonly string[]): string => parts.reduce((one, other) => t("{one} and {other}", { one, other }));
