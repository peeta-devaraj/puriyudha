// The few helpers every part of the page uses. Text is always set as text, never as HTML.
import { t } from "../core/words.ts";

export const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;

export const make = (tag: string, text = "", className = ""): HTMLElement => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
};
export const say = (id: string, text: string): void => {
  if ($(id).textContent !== text) $(id).textContent = text;
};
// A line of the recorded round. It was said in English, so a translation never stands alone.
export function quoted(line: string): HTMLElement[] {
  const words = t(line);
  if (words === line) return [make("span", line)];
  const original = make("span", line, "original");
  original.lang = "en";
  return [make("span", words), original];
}
export const shape = (tag: string, attributes: Record<string, string | number>, ...children: Node[]): SVGElement => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
};
export const wantsStillness = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A kolam: one dot for each thing to do, and a line that closes round it once it is done.
export type Loop = "open" | "explained" | "missed" | "unsure";
export function drawKolam(svg: SVGElement, loops: readonly Loop[]): void {
  const [step, middle] = [26, 15];
  svg.setAttribute("viewBox", `-3 0 ${loops.length * step + 6} ${middle * 2}`);
  svg.replaceChildren(
    ...loops.map((loop, i) => {
      const [from, to] = [i * step, (i + 1) * step];
      return shape("g", { class: loop },
        shape("path", { d: `M${from} ${middle}C${from + 8} -3 ${to - 8} -3 ${to} ${middle}C${to - 8} 33 ${from + 8} 33 ${from} ${middle}Z`, pathLength: 1 }),
        shape("circle", { cx: from + step / 2, cy: middle, r: 3.2 }));
    }),
  );
}
