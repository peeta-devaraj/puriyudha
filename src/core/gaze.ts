// Where she looks. All of it is worked out from her own reading, so her hesitation is
// real: she glances only at ideas she gives a fair chance, and turns as far as she believes.
// Like doll.ts, nothing here can be told which card was drawn.
import type { Reaction } from "./doll.ts";
import type { Probabilities } from "./types.ts";
import { NOT_ENOUGH_ID } from "../settings.ts";

export const GLANCE_FLOOR = 0.1; // below this an idea gets no look
export const MAX_GLANCES = 3;

export type Direction = { x: number; y: number };

// The ideas she takes seriously, weakest first, so that her last look is at the strongest.
export function contenders(reading: Probabilities): string[] {
  return Object.keys(reading)
    .filter((id) => id !== NOT_ENOUGH_ID && reading[id] >= GLANCE_FLOOR)
    .sort((a, b) => reading[a] - reading[b] || (a < b ? -1 : 1))
    .slice(-MAX_GLANCES);
}

// Each idea pulls her toward its place with the strength of its probability. Ideas on
// opposite sides cancel out, so an even spread leaves her looking straight at the player.
export function lean(reading: Probabilities, places: Readonly<Record<string, Direction>>): Direction {
  let [x, y] = [0, 0];
  for (const [id, place] of Object.entries(places)) {
    x += place.x * (reading[id] ?? 0);
    y += place.y * (reading[id] ?? 0);
  }
  return { x, y };
}

export type Mood = "listening" | "thinking" | "unsure" | "sure" | "revised";
export function moodOf(isThinking: boolean, hasReading: boolean, reaction: Reaction): Mood {
  if (isThinking) return "thinking";
  if (!hasReading) return "listening";
  return reaction.guess === null ? "unsure" : reaction.revised ? "revised" : "sure";
}
