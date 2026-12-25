// How she reacts. She is given her own readings and the names on her list, nothing
// else. There is no parameter for the card, so she cannot react differently to a
// right guess and a wrong one.
import { NOT_ENOUGH_ID, THRESHOLD } from "../settings.ts";
import { isLocked, normalisedEntropy, topOption, tornPair } from "./belief.ts";
import type { Probabilities } from "./types.ts";

export type Reaction = {
  says: string;
  sway: number; // 0 is still, 1 is the widest. Taken straight from how spread out her reading is
  guess: string | null; // the concept she is sure enough to name
  previousGuess: string | null; // the last concept she named before this reading
  revised: boolean; // she names a concept, and it is not the one she named before
};

// Rounded down, so 79.96% never shows as the 80% that would have made her guess.
export const percent = (p: number): string => `${(Math.floor(p * 1_000 + 1e-9) / 10).toFixed(1)}%`;

const guessOf = (p: Probabilities) => (isLocked(p, THRESHOLD) ? topOption(p).id : null);

export function react(readings: readonly Probabilities[], nameOf: (id: string) => string): Reaction {
  const now = readings.at(-1);
  if (now === undefined) return { says: "Tell me about it. I'm listening.", sway: 1, guess: null, previousGuess: null, revised: false };

  const guess = guessOf(now);
  const previousGuess = readings.slice(0, -1).map(guessOf).findLast((id) => id !== null) ?? null;
  const base = { sway: normalisedEntropy(now), guess, previousGuess };
  if (guess !== null) {
    if (previousGuess === null) return { ...base, revised: false, says: `Is it ${nameOf(guess)}?` };
    if (previousGuess === guess) return { ...base, revised: false, says: `I still think it's ${nameOf(guess)}.` };
    return { ...base, revised: true, says: `No, wait. Is it ${nameOf(guess)}?` };
  }
  const torn = tornPair(now);
  if (torn) return { ...base, revised: false, says: `I'm stuck between ${nameOf(torn[0])} and ${nameOf(torn[1])}. What's different?` };
  const top = topOption(now);
  if (previousGuess !== null) return { ...base, revised: false, says: "Hmm. Now I'm less sure. Tell me more." };
  if (top.id === NOT_ENOUGH_ID || top.tied) return { ...base, revised: false, says: "That's not enough for me yet. Tell me more." };
  return { ...base, revised: false, says: `Maybe ${nameOf(top.id)}? I'm not sure enough to say.` };
}
