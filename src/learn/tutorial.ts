// The captions for the recorded Dynamic Programming round. Her answers are not here:
// they come from the untouched receipt, and a test holds these words to them.
export type Beat = {
  caption: string;
  next: string | null; // the button that plays the next recorded line
  isChoice: boolean; // the player picks the next line instead
};

export const BEATS: readonly Beat[] = [
  { caption: "The card says Dynamic Programming. The player can't use the name or the words on the card, and she can't see any of it.", next: "Hear the first line", isChoice: false },
  { caption: "She sounds sure, and she's wrong. Splitting a problem up is just as true of recursion. Which line would tell the two apart?", next: null, isChoice: true },
  { caption: "There it is. Plain recursion doesn't save an answer and use it again. Once she heard that, she changed her mind.", next: "Hear the last line", isChoice: false },
  { caption: "That's the skill: find what is true of your idea and not of the one she has in mind.", next: null, isChoice: false },
];

// For the wrong choice. The recorded round doesn't have that line, so she was asked it once
// on another day, see fixtures/other-line.json. A test holds these words to her answer.
export const OTHER_LINE = "That's just as true of recursion, so now she's even surer of it. Try the other line. This one isn't from the recorded round: she was asked it separately, on {day}.";
// Pacing for the recorded round only. The recording holds her answers, not her timing.
export const THINKING_BEAT_MS = 900;
