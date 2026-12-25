// TEST DATA. An offline stand-in for Prism and Saaras, so the page can be played
// without a key or a network. It counts a few cue words. Its guesses mean nothing, and
// the page says so in a red banner. Like Prism, it sees only the request: the lines and
// the list. It can't hear, so every clip gets the same made-up words.
import { HEAR_ENDPOINT, NOT_ENOUGH_ID } from "../settings.ts";

export const STAND_IN_TRANSCRIPT = "Test words, not what you said. Change them before you tell her.";

const CUES: Record<string, readonly string[]> = {
  overfitting: ["old papers", "by heart", "seen before", "too closely", "new questions", "marks", "பழைய கேள்வி", "pazhaya kelvi"],
  underfitting: ["too basic", "never learns", "bad everywhere", "both old and new", "barely studied", "pattern"],
  data_leakage: ["peek", "secret", "cheat", "answer sheet", "too good", "real life"],
  precision: ["flagged", "alerts", "marked", "really were", "trust", "out of those it picked"],
  recall: ["all the real ones", "caught", "slipped", "escaped", "out of every real one", "how many it got"],
  accuracy: ["out of everything", "all guesses", "total", "every guess", "right ones", "score"],
  recursion: ["smaller", "calls", "inside", "same problem", "stops when", "own copy", "தன்னையே", "thannaiye", "சின்ன", "chinna"],
  loop: ["over and over", "round and round", "until", "each item", "keeps going", "block"],
  dynamic_programming: ["save", "saved", "reuse", "only once", "look it up", "same work"],
  stack: ["last one in", "on top", "undo", "pile", "take the top", "most recent"],
  queue: ["ticket counter", "waiting", "join at the back", "leave from the front", "turn", "fair", "பின்னாடி", "pinnadi", "முன்னாடி", "munnadi"],
  linked_list: ["points to", "next one", "treasure hunt", "address", "walk through", "scattered"],
};

export const standIn = (async (url: string, init: RequestInit) => {
  if (url === HEAR_ENDPOINT) return new Response(JSON.stringify({ transcript: STAND_IN_TRANSCRIPT }), { status: 200 });
  const { state, questions } = JSON.parse(String(init.body));
  const heard = state.heard_so_far.join(" \n ").toLowerCase();
  const weights: Record<string, number> = {};
  let cuesHeard = 0;
  for (const id of Object.keys(questions.concept.criteria)) {
    const cues = (CUES[id] ?? []).filter((cue) => heard.includes(cue)).length;
    cuesHeard += cues;
    weights[id] = 1 + 14 * cues * cues;
  }
  if (cuesHeard === 0) weights[NOT_ENOUGH_ID] = 20;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const probabilities = Object.fromEntries(Object.entries(weights).map(([id, weight]) => [id, weight / total]));
  const choice = Object.keys(probabilities).reduce((best, id) => (probabilities[id] > probabilities[best] ? id : best));
  return new Response(
    JSON.stringify({ answers: { concept: { type: "choice", choice, confidence: null, probabilities } }, usage: { input_tokens: 0 } }),
    { status: 200 },
  );
}) as unknown as typeof fetch;
