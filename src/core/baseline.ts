// The non-AI comparison: TF-IDF cosine similarity on character groups.
// It reads the same lines and the same descriptions as the Prism request.
// Its scores are similarities. They are not chances of being right, they are
// never rescaled to add up to 1, and they are never compared with the lock threshold.
import { NOT_ENOUGH_ID } from "../config.ts";
import type { Candidate } from "./types.ts";

export type Similarity = { id: string; similarity: number };

const TIE = 1e-12;

// Groups of 3 to 5 characters inside each word, with one space on each side of
// the word so that beginnings and endings count.
function characterGroups(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  for (const word of words) {
    const letters = [...` ${word} `];
    for (let size = 3; size <= 5; size++) {
      for (let i = 0; i + size <= letters.length; i++) {
        const group = letters.slice(i, i + size).join("");
        counts.set(group, (counts.get(group) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export function rankBaseline(lines: readonly string[], candidates: readonly Candidate[]): Similarity[] {
  // "not_enough_yet" is left out: word overlap has no sensible way to abstain.
  const documents = candidates
    .filter((c) => c.id !== NOT_ENOUGH_ID)
    .map((c) => ({ id: c.id, counts: characterGroups(c.listener_description) }));

  const documentsWith = new Map<string, number>();
  for (const { counts } of documents) {
    for (const group of counts.keys()) documentsWith.set(group, (documentsWith.get(group) ?? 0) + 1);
  }
  // Only groups seen in the descriptions carry weight, because the fit uses them alone.
  const weigh = (counts: Map<string, number>): Map<string, number> => {
    const weights = new Map<string, number>();
    for (const [group, count] of counts) {
      const seenIn = documentsWith.get(group);
      if (seenIn !== undefined) {
        weights.set(group, count * (Math.log((1 + documents.length) / (1 + seenIn)) + 1));
      }
    }
    return weights;
  };
  const length = (weights: Map<string, number>) => Math.sqrt([...weights.values()].reduce((sum, w) => sum + w * w, 0));

  const query = weigh(characterGroups(lines.join(" ")));
  const queryLength = length(query);

  return documents
    .map(({ id, counts }) => {
      const weights = weigh(counts);
      let dot = 0;
      for (const [group, weight] of query) dot += weight * (weights.get(group) ?? 0);
      return { id, similarity: dot === 0 ? 0 : dot / (queryLength * length(weights)) };
    })
    .sort((a, b) => b.similarity - a.similarity || (a.id < b.id ? -1 : 1));
}

// Correct only when the target is strictly ahead. All zeros or a tie at the top is not correct.
export function baselineIsCorrect(ranking: readonly Similarity[], target: string): boolean {
  if (ranking.length < 2 || ranking[0].similarity <= 0) return false;
  return ranking[0].id === target && ranking[0].similarity - ranking[1].similarity > TIE;
}
