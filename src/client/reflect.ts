// After a round. The wall says what she could tell. The floor asks the player what they
// explained, one approved point at a time, with their own lines as the evidence.
import { recognitionOf, summaryOf, factsOf } from "../core/debrief.ts";
import type { Round } from "../core/round.ts";
import { linesHeard, marksOf, newSelfCheck, setMark, settledMark, sinceLastTime, toggleEvidence, toRevisit } from "../core/selfcheck.ts";
import type { Mark, SelfCheck } from "../core/selfcheck.ts";
import { comparisonFor } from "../learn/comparisons.ts";
import { buildComparison } from "./compare.ts";
import { $, drawKolam, make, say, shape } from "./dom.ts";
import { inWords } from "./view.ts";

type Names = (id: string) => string;
const MARKS: Record<Mark, string> = { explained: "explained", missed: "missed", unsure: "not sure" };
const HOW_MANY = ["none of the three points", "one of the three points", "two of the three points", "all three points"];

export function drawTold(round: Round, nameOf: Names): string {
  const r = recognitionOf(round);
  const summary = summaryOf(round, nameOf);
  say("recognition", summary);
  let heard = 0;
  $("trail").replaceChildren(
    ...round.lines.map((line, i) => {
      if (line.reading) heard++;
      const most = line.reading && heard === r.movedMostAt ? ` Her guess moved most here, ${r.movedMostToward ? "toward" : "away from"} your card.` : "";
      const item = make("li");
      item.append(make("b", `Line ${i + 1}`), ` ${line.struck ? "She didn't hear it." : line.reading ? `${inWords(line.reading, nameOf)}.` : "She hasn't answered this line."}${most}`);
      return item;
    }),
  );
  return summary;
}

// ---- One point at a time ----

function drawQuestion(round: Round, check: SelfCheck, at: number, isReplay: boolean): void {
  const point = check.points[at];
  say("ask-title", isReplay ? "Now you judge: did they explain it?" : "Now check yourself: what did you explain?");
  say("facts-why", factsOf(round).why);
  say("point-count", `Point ${at + 1} of ${check.points.length}`);
  say("point-text", point.text);
  say("say-explained", isReplay ? "They explained it" : "I explained it");
  say("say-missed", isReplay ? "They missed it" : "I missed it");
  say("evidence-title", isReplay ? "Which of their lines says it?" : "Which of your lines says it?");
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="mark"]')) radio.checked = radio.value === point.mark;
  $("evidence-lines").replaceChildren(
    ...check.lines.map((text, i) => {
      const leaf = make("label", "", "leaf");
      const box = make("input") as HTMLInputElement;
      [box.type, box.value, box.id] = ["checkbox", String(i), `evidence-${i}`];
      leaf.append(box, make("span", text));
      return leaf;
    }),
  );
  $("check-back").hidden = at === 0;
  say("check-next", at === check.points.length - 1 ? "See what's left" : "Next point");
  drawAnswer(check, at);
}

// Only what an answer changes, so the control in use keeps the focus.
function drawAnswer(check: SelfCheck, at: number): void {
  const point = check.points[at];
  const isClaimed = point.mark === "explained";
  $<HTMLFieldSetElement>("evidence").disabled = !isClaimed;
  for (const i of check.lines.keys()) $<HTMLInputElement>(`evidence-${i}`).checked = point.evidence.includes(i);
  $("evidence").classList.toggle("wanted", isClaimed && point.evidence.length === 0);
  const hint = !isClaimed ? "" : point.evidence.length === 0 ? "Show the line that says it. If none does, it was missed." : "Line selected. You decide whether it supports this point.";
  say("check-hint", hint);
  $("check-hint").classList.remove("asked");
  $("check-next").toggleAttribute("aria-disabled", settledMark(point) === null);
  drawKolam($("check-kolam"), check.points.map((p) => settledMark(p) ?? "open"));
}

// ---- What is left ----

type Outcome = { round: Round; check: SelfCheck; before: SelfCheck | null; isReplay: boolean; isOpen: boolean; nameOf: Names };
function drawOutcome({ round, check, before, isReplay, isOpen, nameOf }: Outcome): void {
  const marks = marksOf(check);
  const explained = marks.filter((mark) => mark === "explained").length;
  const heardNothing = check.lines.length === 0;
  const isSkipped = marks.every((mark) => mark === null);
  // Every mark is the player's word, so the page never says that something was explained.
  say("outcome-title",
    heardNothing ? "She heard nothing, so there is nothing to check yet"
    : isSkipped ? "You skipped the check"
    : `You marked ${HOW_MANY[explained]} as explained`);
  say("outcome-note", `${heardNothing || isSkipped ? "" : "By your own marks. "}Nothing here checked whether ${isReplay ? "their" : "your"} lines are right.`);

  const steps = before ? sinceLastTime(before, check) : null;
  $("findings").replaceChildren(
    ...check.points.map((point, i) => {
      const mark = settledMark(point);
      const item = make("li", "", mark ?? "open");
      const kolam = shape("svg", { class: "kolam", "aria-hidden": "true" });
      drawKolam(kolam, [mark ?? "open"]);
      const body = make("div");
      const step = steps?.[i];
      const now = mark ? `${isReplay ? "Marked by you" : "You marked"}: ${MARKS[mark]}.` : "Not marked.";
      const said = step?.closed ? "Newly marked as explained." : step?.before ? `${now} Last time: ${MARKS[step.before]}.` : now;
      body.append(make("p", point.text, "point-text"), make("p", said, "mark"));
      for (const line of point.evidence) body.append(make("p", check.lines[line], "leaf"));
      item.append(kolam, body);
      return item;
    }),
  );
  $<HTMLAnchorElement>("source").href = round.card.source_url;

  const missing = toRevisit(check).length;
  const isRecognised = recognitionOf(round).result === "recognised";
  const again = !isReplay && (missing > 0 || !isRecognised);
  const howMany = missing === 1 ? "that point" : missing === 2 ? "those two points" : "all three points";
  say("same-card", isReplay ? "Watch it again" : missing === 0 || heardNothing || isSkipped ? "Explain it again" : `Explain it again with ${howMany}`);
  say("new-card", isReplay ? "Your turn: take a card" : "Take a new card");
  $("same-card").classList.toggle("main", again);
  $("new-card").classList.toggle("main", !again);
  $("same-card").hidden = !isOpen && !isReplay;
  $("new-card").hidden = !isOpen;

  const { wrongGuesses } = recognitionOf(round);
  const comparison = comparisonFor(round.card.id, wrongGuesses);
  $("mix-up").hidden = comparison === null;
  if (comparison === null) return;
  const other = comparison.cards.find((id) => id !== round.card.id)!;
  buildComparison($("mix-up"), comparison, wrongGuesses.includes(other) ? `She took it for ${nameOf(other)} on the way` : `Easy to mix up with ${nameOf(other)}`, nameOf);
}

// ---- Going through it ----

type Reflection = { round: Round; before: SelfCheck | null; isReplay: boolean; isOpen: boolean; nameOf: Names; done: (check: SelfCheck) => void };
let open: (Reflection & { check: SelfCheck; at: number }) | null = null;

export function startReflection(about: Reflection): void {
  open = { ...about, check: newSelfCheck(about.round.card.key_points, linesHeard(about.round)), at: 0 };
  if (open.check.lines.length === 0) return conclude();
  $("self-check").hidden = false;
  $("outcome").hidden = true;
  drawQuestion(open.round, open.check, 0, open.isReplay);
}

function conclude(): void {
  if (!open) return;
  const { check, done } = open;
  $("self-check").hidden = true;
  $("outcome").hidden = false;
  drawOutcome(open);
  open = null;
  done(check);
}

function go(to: number): void {
  if (!open) return;
  if (to === open.check.points.length) return conclude(), $("outcome-title").focus();
  open.at = to;
  drawQuestion(open.round, open.check, to, open.isReplay);
  const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="mark"]')];
  (radios.find((radio) => radio.checked) ?? radios[0]).focus();
}

export function wireReflection(): void {
  $("mark-choice").addEventListener("change", (event) => {
    if (!open) return;
    open.check = setMark(open.check, open.at, (event.target as HTMLInputElement).value as Mark);
    drawAnswer(open.check, open.at);
  });
  $("evidence-lines").addEventListener("change", (event) => {
    if (!open) return;
    open.check = toggleEvidence(open.check, open.at, Number((event.target as HTMLInputElement).value));
    drawAnswer(open.check, open.at);
  });
  $("self-check").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!open) return;
    const point = open.check.points[open.at];
    if (settledMark(point) !== null) return go(open.at + 1);
    if (point.mark === null) say("check-hint", "Choose one of the three first.");
    $("check-hint").classList.add("asked");
  });
  $("check-back").addEventListener("click", () => open && go(open.at - 1));
  $("check-skip").addEventListener("click", () => {
    conclude();
    $("outcome-title").focus();
  });
}
