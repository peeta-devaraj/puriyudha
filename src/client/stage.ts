// Everything that moves on the stage: the doll, the lamps and the light on the wall. All
// of it comes from her reading and her reaction. Nothing here is told which card was drawn.
import { percent } from "../core/doll.ts";
import type { Reaction } from "../core/doll.ts";
import { contenders, lean, moodOf } from "../core/gaze.ts";
import type { Direction, Mood } from "../core/gaze.ts";
import type { Card, Probabilities } from "../core/types.ts";
import { t } from "../core/words.ts";
import { NOT_ENOUGH_ID } from "../settings.ts";
import { hush, sayAloud } from "./aloud.ts";
import { $, make, shape, wantsStillness } from "./dom.ts";

const groups = (): Record<string, string> => ({
  model_fit: t("How well a model learned"),
  scores: t("How good its guesses are"),
  repetition: t("Doing something many times"),
  structures: t("Keeping things in order"),
});
export const groupsOf = (deck: readonly Card[]) => Object.entries(groups()).map(([group, title]) => ({ title, cards: deck.filter((card) => card.group === group) }));

const GLANCE_MS = 460; // one look at one idea
const SMALLEST_SHOWN = 0.05; // smaller numbers are in "Her exact numbers"
const ASIDES: Record<Mood, string> = { listening: "", thinking: "ம்ம்…", unsure: "ம்ம்ம்?", sure: "ஓ!", revised: "அட, இல்ல!" };

const words = new Map<string, HTMLElement>();
let timers: number[] = [];

export function buildStage(deck: readonly Card[]): void {
  const add = (word: HTMLElement, id: string, name: string) => {
    word.append(make("span", "", "lamp"), make("span", name, "name"), make("span", "", "number"));
    words.set(id, word);
  };
  for (const [i, { title, cards }] of groupsOf(deck).entries()) {
    const list = make("ul");
    for (const card of cards) {
      const word = make("li", "", "word");
      add(word, card.id, card.name_en);
      list.append(word);
    }
    $(i < 2 ? "words-left" : "words-right").append(make("h3", title), list);
  }
  add($("not-enough"), NOT_ENOUGH_ID, t("not enough yet"));
  drawFloor();
}

// The kolam she sits on: one unbroken line that loops around eight dots.
function drawFloor(): void {
  const at = (t: number, r: number, loop: number) => `${(120 + 1.25 * (r * Math.cos(t) + loop * Math.cos(7 * t))).toFixed(1)} ${(288 + 0.2 * (r * Math.sin(t) - loop * Math.sin(7 * t))).toFixed(1)}`;
  const line = Array.from({ length: 241 }, (_, i) => at((i / 240) * 2 * Math.PI, 84, 34)).join("L");
  const dots = Array.from({ length: 8 }, (_, i) => at((i / 8) * 2 * Math.PI, 100, 0).split(" "));
  $("floor-kolam").replaceChildren(shape("path", { d: `M${line}Z` }), ...dots.map(([cx, cy]) => shape("ellipse", { cx, cy, rx: 2.6, ry: 1.2 })));
}

function directions(): Record<string, Direction> {
  const face = $("doll").getBoundingClientRect();
  const [x, y] = [face.x + face.width / 2, face.y + face.height * 0.32];
  const places: Record<string, Direction> = {};
  for (const [id, word] of words) {
    const lamp = word.querySelector(".lamp")!.getBoundingClientRect();
    if (id === NOT_ENOUGH_ID || lamp.width === 0) continue;
    const [dx, dy] = [lamp.x + lamp.width / 2 - x, lamp.y + lamp.height / 2 - y];
    const distance = Math.hypot(dx, dy) || 1;
    places[id] = { x: dx / distance, y: dy / distance };
  }
  return places;
}
const aim = ({ x, y }: Direction) => {
  $("doll").style.setProperty("--x", x.toFixed(3));
  $("doll").style.setProperty("--y", y.toFixed(3));
};
const rest = () => {
  hush();
  for (const timer of timers) clearTimeout(timer);
  timers = [];
};
const later = (ms: number, what: () => void) => timers.push(window.setTimeout(what, ms));

function light(reading: Probabilities | undefined): void {
  const top = reading && contenders(reading).at(-1);
  $("glow").style.setProperty("--p", String(top ? reading[top] : 0));
  if (!top) return;
  const [stage, lamp] = [$("stage").getBoundingClientRect(), words.get(top)!.querySelector(".lamp")!.getBoundingClientRect()];
  $("glow").style.translate = `${lamp.x + lamp.width / 2 - stage.x}px ${lamp.y + lamp.height / 2 - stage.y}px`;
}

function showLamps(reading: Probabilities | undefined): void {
  for (const [id, word] of words) {
    const p = reading?.[id] ?? 0;
    word.style.setProperty("--p", String(p));
    word.classList.toggle("low", p < SMALLEST_SHOWN);
    word.querySelector(".number")!.textContent = p >= SMALLEST_SHOWN ? percent(p) : "";
  }
}

// She looks at each idea she takes seriously, weakest first, then says what she thinks.
// While she is unsure between two or more, she keeps looking from one to the other.
function look(reading: Probabilities, mood: Mood, clip: string): void {
  const places = directions();
  const seen = contenders(reading);
  const still = wantsStillness();
  const wait = still || seen.length < 2 ? 0 : (seen.length - 1) * GLANCE_MS;
  $("stage").style.setProperty("--after", `${wait}ms`);
  later(wait, () => void sayAloud(clip));
  if (still) return aim(lean(reading, places));
  for (const [i, id] of seen.entries()) later(i * GLANCE_MS, () => aim(places[id] ?? { x: 0, y: 0 }));
  later(wait + 500, () => aim(lean(reading, places)));
  if (mood !== "unsure" || seen.length < 2) return;
  const pair = seen.slice(-2);
  const back = (turn: number) => later(1_500, () => (aim(places[pair[turn % 2]] ?? { x: 0, y: 0 }), back(turn + 1)));
  later(wait + 600, () => back(0));
}

export type Scene = { reading: Probabilities | undefined; reaction: Reaction; isThinking: boolean; isNew: boolean; coversEars: boolean };
export function drawStage({ reading, reaction, isThinking, isNew, coversEars }: Scene): void {
  const doll = $("doll");
  const mood = moodOf(isThinking, reading !== undefined, reaction);
  doll.style.setProperty("--sway", String(reaction.sway));
  doll.dataset.mood = mood;
  doll.classList.toggle("deaf", coversEars);
  doll.classList.remove("hiding");
  $("aside").textContent = ASIDES[mood];
  showLamps(reading);
  if (!isNew) {
    if (reading === undefined || isThinking) rest(), aim({ x: 0, y: 0 });
    if (reading === undefined) light(undefined);
    return;
  }
  rest();
  light(reading);
  look(reading!, mood, reaction.clip);
  for (const node of [doll, $("bubble").parentElement!, $("state")]) {
    node.classList.remove("nod", "rethink", "fresh");
    void node.getBoundingClientRect(); // lets the same movement play again
    node.classList.add("fresh");
  }
  if (reaction.guess) doll.classList.add(reaction.revised ? "rethink" : "nod");
}

// Between rounds. While the player looks at a card, she covers her eyes.
export function pose(mood: Mood, says: string, isHiding = false): void {
  rest();
  const doll = $("doll");
  doll.dataset.mood = mood;
  doll.classList.remove("nod", "rethink", "deaf");
  doll.classList.toggle("hiding", isHiding);
  doll.style.setProperty("--sway", isHiding ? "0" : mood === "listening" ? "1" : "0.15");
  aim({ x: 0, y: 0 });
  showLamps(undefined);
  light(undefined);
  $("aside").textContent = "";
  $("bubble").textContent = says;
}
