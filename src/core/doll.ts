// How she reacts. She is given her own readings and the names on her list, nothing
// else. There is no parameter for the card, so she cannot react differently to a
// right guess and a wrong one.
import { NOT_ENOUGH_ID, THRESHOLD } from "../settings.ts";
import { isLocked, normalisedEntropy, topOption, tornPair } from "./belief.ts";
import type { Probabilities } from "./types.ts";
import { t } from "./words.ts";

export type Reaction = {
  says: string;
  clip: string; // the recording of that line, see everyClip
  sway: number; // 0 is still, 1 is the widest. Taken straight from how spread out her reading is
  guess: string | null; // the concept she is sure enough to name
  previousGuess: string | null; // the last concept she named before this reading
  revised: boolean; // she names a concept, and it is not the one she named before
};

// Rounded down, so 79.96% never shows as the 80% that would have made her guess.
export const percent = (p: number): string => `${(Math.floor(p * 1_000 + 1e-9) / 10).toFixed(1)}%`;

// Every line she has. With a voice, each of these is one recording, made beforehand.
const ABOUT = {
  guess: (name: string) => t("Is it {name}?", { name }),
  still: (name: string) => t("I still think it's {name}.", { name }),
  revised: (name: string) => t("No, wait. Is it {name}?", { name }),
  maybe: (name: string) => t("Maybe {name}? I'm not sure enough to say.", { name }),
};
const PLAIN = {
  listening: () => t("Tell me about it. I'm listening."),
  less_sure: () => t("Hmm. Now I'm less sure. Tell me more."),
  not_enough: () => t("That's not enough for me yet. Tell me more."),
  stuck: () => "I'm stuck between two ideas. What's different?", // the bubble names both. That would be 132 recordings
};
export const everyClip = (ideas: readonly { id: string; name_en: string }[]): { clip: string; text: string }[] => [
  ...Object.entries(PLAIN).map(([clip, words]) => ({ clip, text: words() })),
  ...Object.entries(ABOUT).flatMap(([kind, words]) => ideas.map(({ id, name_en }) => ({ clip: `${kind}.${id}`, text: words(name_en) }))),
];

// What she says between rounds. These have no recording.
export const BETWEEN = {
  watch: () => t("Watch me change my mind."),
  choose: () => t("I know twelve ideas. Which one are you thinking of?"),
  hiding: () => t("Read your card. I'm not looking."),
  hiding_again: () => t("Tell me again. I'm not looking."),
  asking: () => t("One question first."),
};

const guessOf = (p: Probabilities) => (isLocked(p, THRESHOLD) ? topOption(p).id : null);

export function react(readings: readonly Probabilities[], nameOf: (id: string) => string): Reaction {
  const now = readings.at(-1);
  if (now === undefined) return { says: PLAIN.listening(), clip: "listening", sway: 1, guess: null, previousGuess: null, revised: false };

  const guess = guessOf(now);
  const previousGuess = readings.slice(0, -1).map(guessOf).findLast((id) => id !== null) ?? null;
  const about = (kind: keyof typeof ABOUT, id: string) => ({ says: ABOUT[kind](nameOf(id)), clip: `${kind}.${id}` });
  const base = { sway: normalisedEntropy(now), guess, previousGuess };
  if (guess !== null) {
    if (previousGuess === null) return { ...base, revised: false, ...about("guess", guess) };
    if (previousGuess === guess) return { ...base, revised: false, ...about("still", guess) };
    return { ...base, revised: true, ...about("revised", guess) };
  }
  const torn = tornPair(now);
  if (torn) return { ...base, revised: false, says: t("I'm stuck between {one} and {other}. What's different?", { one: nameOf(torn[0]), other: nameOf(torn[1]) }), clip: "stuck" };
  const top = topOption(now);
  if (previousGuess !== null) return { ...base, revised: false, says: PLAIN.less_sure(), clip: "less_sure" };
  if (top.id === NOT_ENOUGH_ID || top.tied) return { ...base, revised: false, says: PLAIN.not_enough(), clip: "not_enough" };
  return { ...base, revised: false, ...about("maybe", top.id) };
}
