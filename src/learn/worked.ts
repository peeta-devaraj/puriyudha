// The sums behind the comparisons. The pictures are drawn from these, and the tests
// compare every number in the text with them, so a picture can't contradict its caption.

// ---- A net in a pond: precision and recall ----

export type Thing = { kind: "fish" | "slipper"; x: number; y: number };
// Measured from the middle of the net. The small net reaches 34, the big one 80.
const ring = (kind: Thing["kind"], count: number, radius: number, start: number): Thing[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = ((start + (360 / count) * i) * Math.PI) / 180;
    return { kind, x: Math.round(Math.cos(angle) * radius * 1.5), y: Math.round(Math.sin(angle) * radius) };
  });
export const NETS = { small: 34, big: 80 } as const;
export const POND: readonly Thing[] = [
  ...ring("fish", 4, 22, 45), { kind: "slipper", x: 0, y: 0 },
  ...ring("fish", 5, 66, 18), ...ring("slipper", 8, 50, 0),
  { kind: "fish", x: 142, y: -38 }, { kind: "slipper", x: -145, y: 34 },
];
const reach = (thing: Thing) => Math.hypot(thing.x / 1.5, thing.y); // the net is wider than high
export const isCaught = (thing: Thing, net: keyof typeof NETS): boolean => reach(thing) < NETS[net];
export function haul(net: keyof typeof NETS) {
  const caught = POND.filter((thing) => isCaught(thing, net));
  const fish = caught.filter((thing) => thing.kind === "fish").length;
  const allFish = POND.filter((thing) => thing.kind === "fish").length;
  return { fish, slippers: caught.length - fish, allFish, precision: fish / caught.length, recall: fish / allFish };
}

// ---- Ways up four steps, one or two at a time: recursion and dynamic programming ----

export type Climb = { steps: number; use: "worked_out" | "looked_up" | "skipped"; parts: Climb[] };
export function climbs(steps: number, keepsAnswers: boolean): { tree: Climb; workedOut: number; lookedUp: number; ways: number } {
  const kept = new Set<number>();
  let [workedOut, lookedUp] = [0, 0];
  const go = (n: number, isSkipped: boolean): Climb => {
    const isKept = keepsAnswers && kept.has(n);
    const use = isSkipped ? "skipped" : isKept ? "looked_up" : "worked_out";
    if (use === "worked_out") workedOut++;
    if (use === "looked_up") lookedUp++;
    const parts = n < 2 ? [] : [go(n - 1, isSkipped || isKept), go(n - 2, isSkipped || isKept)];
    if (use === "worked_out") kept.add(n);
    return { steps: n, use, parts };
  };
  const ways = (n: number): number => (n < 2 ? 1 : ways(n - 1) + ways(n - 2));
  return { tree: go(steps, false), workedOut, lookedUp, ways: ways(steps) };
}

// ---- A line through some dots: overfitting and underfitting. Made-up numbers. ----

export type Dot = readonly [x: number, y: number];
export const SEEN: readonly Dot[] = [[0, 2.1], [1, 4.6], [2, 5.3], [3, 7.7], [4, 7.2], [5, 8.6], [6, 7.3], [7, 7.4]];
export const NEW_DOTS: readonly Dot[] = [[0.5, 2.7], [1.5, 5.8], [2.5, 5.9], [3.5, 8.1], [4.5, 7.4], [5.5, 8.4], [6.5, 7.0]];
export const LINES = { straight: 1, gentle: 2, wobbly: 7 } as const; // how many bends each may use
export type LineName = keyof typeof LINES;

// Least squares, by solving the normal equations. With eight dots, degree 7 meets them all.
export function fitted(name: LineName): (x: number) => number {
  const size = LINES[name] + 1;
  const power = (x: number, k: number) => ((x - 3.5) / 3.5) ** k; // centred, so the sums stay small
  const rows = Array.from({ length: size }, (_, i) => [
    ...Array.from({ length: size }, (_, j) => SEEN.reduce((sum, [x]) => sum + power(x, i) * power(x, j), 0)),
    SEEN.reduce((sum, [x, y]) => sum + power(x, i) * y, 0),
  ]);
  for (let i = 0; i < size; i++) {
    const best = rows.slice(i).reduce((top, row, k) => (Math.abs(row[i]) > Math.abs(rows[top][i]) ? i + k : top), i);
    [rows[i], rows[best]] = [rows[best], rows[i]];
    for (let r = 0; r < size; r++) {
      if (r === i) continue;
      const factor = rows[r][i] / rows[i][i];
      for (let c = i; c <= size; c++) rows[r][c] -= factor * rows[i][c];
    }
  }
  const weights = rows.map((row, i) => row[size] / row[i]);
  return (x) => weights.reduce((sum, weight, k) => sum + weight * power(x, k), 0);
}
export const averageMiss = (name: LineName, dots: readonly Dot[]): number => {
  const line = fitted(name);
  return dots.reduce((sum, [x, y]) => sum + Math.abs(line(x) - y), 0) / dots.length;
};

// ---- Bangles and a ticket counter: stack and queue ----

export const leavingOrder = (kind: "stack" | "queue", items: readonly number[]): number[] => (kind === "stack" ? items.toReversed() : [...items]);
