// One small example for a pair that is easy to mix up: a picture, a question, and
// something to try. The pictures are drawn from the sums in learn/worked.ts.
import type { Comparison } from "../learn/comparisons.ts";
import { t } from "../core/words.ts";
import { averageMiss, climbs, fitted, haul, isCaught, leavingOrder, LINES, NETS, NEW_DOTS, POND, SEEN } from "../learn/worked.ts";
import type { Climb, LineName } from "../learn/worked.ts";
import { make, shape } from "./dom.ts";

type Picture = { views: { name: string; label: string }[]; show: (view: string, isAnswered: boolean) => string }; // returns the caption
const whole = (share: number) => `${Math.round(share * 100)}%`;
const svgIn = (box: HTMLElement, viewBox: string, label: string) => {
  const svg = shape("svg", { viewBox, role: "img", "aria-label": label });
  box.replaceChildren(svg);
  return svg;
};

function net(box: HTMLElement): Picture {
  const svg = svgIn(box, "-182 -92 364 184", t("A pond with ten fish and some slippers, and a net"));
  const circle = shape("ellipse", { class: "net", cx: 0, cy: 0, rx: NETS.small * 1.5, ry: NETS.small });
  const things = POND.map((thing) => {
    const drawn = thing.kind === "fish"
      ? shape("path", { class: "fish", d: "M-11 0C-6-8 5-7 9 0L16-6V6L9 0C5 7-6 8-11 0Z" })
      : shape("g", { class: "slipper" }, shape("path", { d: "M-15 0C-15-7-7-7-1-5C5-3 14-8 15 0C14 8 5 3-1 5C-7 7-15 7-15 0Z" }), shape("path", { class: "strap", d: "M10 0L0-5M10 0L0 5" }));
    return { thing, drawn, holder: shape("g", { transform: `translate(${thing.x} ${thing.y})` }, drawn) };
  });
  svg.append(shape("ellipse", { class: "pond", cx: 0, cy: 0, rx: 180, ry: 90 }), circle, ...things.map(({ holder }) => holder));
  return {
    views: [{ name: "small", label: t("Small net") }, { name: "big", label: t("Big net") }],
    show: (view) => {
      const size = view as keyof typeof NETS;
      circle.style.scale = String(NETS[size] / NETS.small);
      for (const { thing, drawn } of things) drawn.classList.toggle("caught", isCaught(thing, size));
      const { fish, slippers, allFish, precision, recall } = haul(size);
      return `${t("Precision: {fish} of the {things} things in the net are fish, {share}.", { fish, things: fish + slippers, share: whole(precision) })} ${t("Recall: {fish} of the {all} fish are in the net, {share}.", { fish, all: allFish, share: whole(recall) })}`;
    },
  };
}

function climb(box: HTMLElement): Picture {
  const svg = svgIn(box, "0 0 364 190", t("The climb of four steps, split into smaller climbs"));
  const draw = (tree: Climb) => {
    let column = 0;
    const [lines, nodes]: [SVGElement[], SVGElement[]] = [[], []];
    const place = (part: Climb, depth: number): [number, number] => {
      const left = part.parts[0] && place(part.parts[0], depth + 1);
      const x = 22 + column++ * 40;
      const right = part.parts[1] && place(part.parts[1], depth + 1);
      const y = 24 + depth * 47;
      for (const to of [left, right]) if (to) lines.push(shape("path", { class: `branch ${part.use === "worked_out" ? "" : "skipped"}`, d: `M${x} ${y}L${to[0]} ${to[1]}` }));
      const number = shape("text", { x, y: y + 6, "text-anchor": "middle" });
      number.textContent = String(part.steps);
      nodes.push(shape("g", { class: part.use }, shape("circle", { cx: x, cy: y, r: 17 }), number));
      return [x, y];
    };
    place(tree, 0);
    svg.replaceChildren(...lines, ...nodes);
  };
  return {
    views: [{ name: "plain", label: t("Plain recursion") }, { name: "kept", label: t("Answers kept") }],
    show: (view) => {
      const { tree, workedOut, lookedUp } = climbs(4, view === "kept");
      draw(tree);
      return view === "kept"
        ? t("{worked_out} climbs worked out. {known} were already known, so they were only looked up, and nothing below them was needed.", { worked_out: workedOut, known: lookedUp })
        : t("Each circle is a climb of that many steps. {worked_out} climbs worked out, some of them more than once.", { worked_out: workedOut });
    },
  };
}

function line(box: HTMLElement): Picture {
  const svg = svgIn(box, "0 0 364 190", t("Tea sold on cold and warm days, with a line drawn through the dots"));
  const at = (x: number, y: number) => [22 + x * 45.7, 178 - y * 15.5] as const;
  const path = shape("path", { class: "fit" });
  const dot = (kind: string) => ([x, y]: readonly [number, number]) => shape("circle", { class: kind, cx: at(x, y)[0], cy: at(x, y)[1], r: 5.5 });
  const fresh = NEW_DOTS.map(dot("new"));
  svg.append(shape("path", { class: "axis", d: "M12 8V182H356" }), path, ...SEEN.map(dot("seen")), ...fresh);
  const names: Record<LineName, string> = { straight: t("Straight"), gentle: t("Gentle"), wobbly: t("Wobbly") };
  return {
    views: (["wobbly", "gentle", "straight"] as const).map((name) => ({ name, label: names[name] })),
    show: (view, isAnswered) => {
      const name = view as keyof typeof LINES;
      const f = fitted(name);
      path.setAttribute("d", `M${Array.from({ length: 141 }, (_, i) => at(i / 20, f(i / 20)).map((n) => n.toFixed(1)).join(" ")).join("L")}`);
      for (const node of fresh) node.classList.toggle("unseen-yet", !isAnswered);
      const old = averageMiss(name, SEEN).toFixed(1);
      return isAnswered
        ? t("Off by {old} on average for the old days, and by {fresh} for the new ones (hollow dots).", { old, fresh: averageMiss(name, NEW_DOTS).toFixed(1) })
        : t("Off by {old} on average for the old days.", { old });
    },
  };
}

function order(box: HTMLElement): Picture {
  const svg = svgIn(box, "0 0 364 190", t("Four bangles on an arm, and four people at a ticket counter"));
  const items = [1, 2, 3, 4];
  const label = (text: number, x: number, y: number) => {
    const node = shape("text", { x, y, "text-anchor": "middle" });
    node.textContent = String(text);
    return node;
  };
  const bangles = items.map((n) => shape("g", { class: "item" }, shape("ellipse", { class: "bangle-ring", cx: 100 + n * 38, cy: 45, rx: 11, ry: 35 }), label(n, 100 + n * 38, 95)));
  const people = items.map((n) => shape("g", { class: "item" }, shape("path", { class: "person", d: `M${292 - n * 50} 168c0-32 30-32 30 0z` }), shape("circle", { class: "person", cx: 307 - n * 50, cy: 131, r: 10 }), label(n, 307 - n * 50, 164)));
  svg.append(
    shape("path", { class: "limb", d: "M20 28H262C292 28 304 34 318 40C324 46 318 54 306 54C296 62 280 62 262 62H20Z" }), ...bangles,
    shape("path", { class: "counter", d: "M300 112H352V172H300ZM308 120H344V142H308Z" }), ...people,
  );
  const [offArm, served] = [leavingOrder("stack", items), leavingOrder("queue", items)];
  return {
    views: items.map((n) => ({ name: String(n), label: n === 1 ? t("Take one from each") : t("And the next") })),
    show: (view, isAnswered) => {
      const gone = isAnswered ? Number(view) : 0;
      for (const n of items) {
        bangles[n - 1].classList.toggle("gone", offArm.indexOf(n) < gone);
        people[n - 1].classList.toggle("gone", served.indexOf(n) < gone);
      }
      return gone === 0 ? t("Bangle 4 went on last. Person 4 came last.") : t("Gone so far: bangles {bangles}, and people {people}.", { bangles: offArm.slice(0, gone).join(", "), people: served.slice(0, gone).join(", ") });
    },
  };
}

const PICTURES: Record<Comparison["id"], (box: HTMLElement) => Picture> = { net, climb, line, order };

export function buildComparison(box: HTMLElement, comparison: Comparison, lead: string, nameOf: (id: string) => string): void {
  const { id, title, scene, question, options, rules, cards, approved } = comparison;
  const [frame, caption, feedback] = [make("div", "", "picture"), make("p", "", "small"), make("p", "", "verdict")];
  feedback.setAttribute("role", "status");
  const picture = PICTURES[id](frame);
  const [asked, tries, rule] = [make("div", "", "options"), make("div", "", "buttons"), make("dl", "", "rules")];
  const isStepped = id === "order"; // its views are steps in time, so one button walks through them
  let now = picture.views[0].name;
  const show = (view: string, isAnswered: boolean) => {
    now = view;
    caption.textContent = picture.show(view, isAnswered);
    for (const button of tries.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.view === view));
  };
  const answered = () => {
    if (isStepped) {
      const step = make("button", picture.views[1].label) as HTMLButtonElement;
      step.type = "button";
      step.addEventListener("click", () => {
        const next = picture.views[picture.views.findIndex((view) => view.name === now) + 1] ?? picture.views[0];
        show(next.name, true);
        step.textContent = next === picture.views.at(-1) ? t("Start again") : t("And the next");
      });
      tries.replaceChildren(step);
    } else {
      tries.replaceChildren(...picture.views.map(({ name, label }) => {
        const button = make("button", label) as HTMLButtonElement;
        button.type = "button";
        button.dataset.view = name;
        button.addEventListener("click", () => show(name, true));
        return button;
      }));
    }
    rule.replaceChildren(...cards.flatMap((card, i) => [make("dt", nameOf(card)), make("dd", t(rules[i]))]));
    show(id === "net" ? "big" : id === "climb" ? "kept" : picture.views[0].name, true);
  };
  for (const option of options) {
    const button = make("button", t(option.text), "option") as HTMLButtonElement;
    button.type = "button";
    button.addEventListener("click", () => {
      button.dataset.answer = option.isRight ? "right" : "wrong";
      feedback.dataset.answer = button.dataset.answer;
      feedback.textContent = `${option.isRight ? t("Yes.") : t("Not quite.")} ${t(option.why)}`;
      if (option.isRight && rule.childElementCount === 0) answered();
    });
    asked.append(button);
  }
  box.replaceChildren(
    ...(lead ? [make("p", lead, "label")] : []), make("h3", t(title)), make("p", t(scene)), frame, caption, tries, make("p", t(question), "question"), asked, feedback, rule,
    make("p", `${approved ? "" : `${t("A draft example that nobody has reviewed yet.")} `}${t("It asks about the example only and doesn't grade your explanation.")}`, "small"),
  );
  show(now, false);
}
