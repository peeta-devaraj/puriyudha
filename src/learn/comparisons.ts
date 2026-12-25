// Four pairs of ideas that are easy to mix up, each with one small example to work out.
// DRAFT content written by Claude. The owner has approved the cards' key points, not
// these, and the page says so. They judge the player's answer to a fixed question, never
// anything the player wrote about a card.

export type Option = { text: string; isRight: boolean; why: string };
export type Comparison = {
  id: "net" | "climb" | "line" | "order";
  cards: readonly [string, string];
  title: string;
  scene: string;
  question: string;
  options: readonly Option[];
  rules: readonly [string, string]; // what to ask yourself, one for each card
  approved: boolean;
};

export const COMPARISONS: readonly Comparison[] = [
  {
    id: "net",
    cards: ["precision", "recall"],
    title: "One net, two scores",
    scene: "A pond has 10 fish and some old slippers. A small net brings up 4 fish and 1 slipper.",
    question: "A much bigger net brings up 9 fish and 9 slippers. What happened to the two scores?",
    options: [
      { text: "Both went up", isRight: false, why: "More of the fish were caught, so recall did go up. Now look inside the net: half of it is slippers." },
      { text: "Recall went up, precision went down", isRight: true, why: "9 of the 10 fish are in the net, so recall went from 40% to 90%. Only 9 of the 18 things in it are fish, so precision fell from 80% to 50%." },
      { text: "Precision went up, recall went down", isRight: false, why: "Other way round. Recall counts how much of the pond's fish you caught, and that grew." },
    ],
    rules: ["Look inside the net. How much of it is fish?", "Look at the whole pond. How much of its fish is in the net?"],
    approved: false,
  },
  {
    id: "climb",
    cards: ["recursion", "dynamic_programming"],
    title: "Four steps, one or two at a time",
    scene: "How many ways are there up 4 steps? Ways up 4 is ways up 3 plus ways up 2, and so on down. Both ideas can split it like that.",
    question: "What does dynamic programming do that plain recursion doesn't?",
    options: [
      { text: "It splits the climb into smaller climbs", isRight: false, why: "Both do that, which is why they are easy to mix up. Look for what only one of them does." },
      { text: "It keeps each answer and uses it again", isRight: true, why: "The same small climbs keep turning up. Plain recursion works out 9 climbs here. With the answers kept, it takes only 5." },
      { text: "It never calls itself", isRight: false, why: "It may. A function that calls itself and keeps its answers is dynamic programming too." },
    ],
    rules: ["Solves a problem by calling itself on smaller ones.", "Works out each smaller problem once, keeps the answer and uses it again."],
    approved: false,
  },
  {
    id: "line",
    cards: ["overfitting", "underfitting"],
    title: "Three lines through the same dots",
    scene: "Each dot is one day at a tea stall: how cold it was, and how many teas were sold. The numbers are made up. The wobbly line goes through every dot it was drawn from.",
    question: "New days come in. Which line will be furthest off?",
    options: [
      { text: "The straight one", isRight: false, why: "It is off by about as much on new days as on old ones, because it is too plain for the pattern. One line does worse than that on new days." },
      { text: "The gentle curve", isRight: false, why: "It misses a little on the old days, and only a little on the new ones too." },
      { text: "The wobbly one", isRight: true, why: "It was perfect on the old days and is the worst on the new ones. It learned the accidents along with the pattern." },
    ],
    rules: ["Great on what it has seen, poor on anything new.", "Poor on both. Too simple for the pattern."],
    approved: false,
  },
  {
    id: "order",
    cards: ["stack", "queue"],
    title: "Bangles and a ticket counter",
    scene: "Four bangles go onto an arm, 1 to 4. Four people join at a ticket counter, 1 to 4.",
    question: "Which bangle comes off first, and who is served first?",
    options: [
      { text: "Bangle 1 and person 1", isRight: false, why: "Right about the counter. But bangle 1 is behind the other three." },
      { text: "Bangle 4 and person 4", isRight: false, why: "Right about the bangles. But person 4 would be jumping the queue." },
      { text: "Bangle 4 and person 1", isRight: true, why: "The last bangle on is the first one off. At the counter, whoever came first goes first." },
    ],
    rules: ["The newest leaves first. In and out at the same end.", "The oldest leaves first. In at one end, out at the other."],
    approved: false,
  },
];

// The pair the player and the doll actually mixed up, if there is one for it. Otherwise
// the card's own look-alike. Some cards have none.
export function comparisonFor(cardId: string, mixedUpWith: readonly string[] = []): Comparison | null {
  const own = COMPARISONS.filter(({ cards }) => cards.includes(cardId));
  return own.find(({ cards }) => cards.some((id) => id !== cardId && mixedUpWith.includes(id))) ?? own[0] ?? null;
}
// Only the exact pair, for a hint in the middle of a round.
export const exactPair = (cardId: string, otherId: string | null): Comparison | null =>
  COMPARISONS.find(({ cards }) => otherId !== null && otherId !== cardId && cards.includes(cardId) && cards.includes(otherId)) ?? null;
