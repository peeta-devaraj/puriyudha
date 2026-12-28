// After a round. The wall says what she could tell. The floor asks the player what they
// explained, one approved point at a time, with their own lines as the evidence.
import { recognitionOf, summaryOf, factsOf } from "../core/debrief.ts";
import type { Round } from "../core/round.ts";
import { linesHeard, marksOf, newSelfCheck, setMark, settledMark, sinceLastTime, toggleEvidence, toRevisit } from "../core/selfcheck.ts";
import type { Mark, SelfCheck } from "../core/selfcheck.ts";
import { t } from "../core/words.ts";
import { comparisonFor } from "../learn/comparisons.ts";
import { buildComparison } from "./compare.ts";
import { $, drawKolam, make, quoted, say, shape } from "./dom.ts";
import { inWords } from "./view.ts";

type Names = (id: string) => string;
const markedNow = (mark: Mark, isReplay: boolean): string =>
  isReplay
    ? { explained: t("Marked by you: explained."), missed: t("Marked by you: missed."), unsure: t("Marked by you: not sure.") }[mark]
    : { explained: t("You marked: explained."), missed: t("You marked: missed."), unsure: t("You marked: not sure.") }[mark];
const markedBefore = (mark: Mark): string => ({ explained: t("Last time: explained."), missed: t("Last time: missed."), unsure: t("Last time: not sure.") })[mark];
const howMany = (explained: number): string =>
  [t("You marked none of the three points as explained"), t("You marked one of the three points as explained"), t("You marked two of the three points as explained"), t("You marked all three points as explained")][explained];

export function drawTold(round: Round, nameOf: Names): string {
  const r = recognitionOf(round);
  const summary = summaryOf(round, nameOf);
  say("recognition", summary);
  let heard = 0;
  $("trail").replaceChildren(
    ...round.lines.map((line, i) => {
      if (line.reading) heard++;
      const most = line.reading && heard === r.movedMostAt ? ` ${r.movedMostToward ? t("Her guess moved most here, toward the right card.") : t("Her guess moved most here, away from the right card.")}` : "";
      const item = make("li");
      item.append(make("b", t("Line {number}", { number: i + 1 })), ` ${line.struck ? t("She didn't hear it.") : line.reading ? `${inWords(line.reading, nameOf)}.` : t("She hasn't answered this line.")}${most}`);
      return item;
    }),
  );
  return summary;
}

// ---- One point at a time ----

function drawQuestion(round: Round, check: SelfCheck, at: number, isReplay: boolean): void {
  const point = check.points[at];
  say("ask-title", isReplay ? t("Now you judge: did they explain it?") : t("Now check yourself: what did you explain?"));
  say("facts-why", factsOf(round).why);
  say("point-count", t("Point {number} of {all}", { number: at + 1, all: check.points.length }));
  say("point-text", t(point.text));
  say("say-explained", isReplay ? t("They explained it") : t("I explained it"));
  say("say-missed", isReplay ? t("They missed it") : t("I missed it"));
  say("evidence-title", isReplay ? t("Which of their lines says it?") : t("Which of your lines says it?"));
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="mark"]')) radio.checked = radio.value === point.mark;
  $("evidence-lines").replaceChildren(
    ...check.lines.map((text, i) => {
      const leaf = make("label", "", "leaf");
      const box = make("input") as HTMLInputElement;
      [box.type, box.value, box.id] = ["checkbox", String(i), `evidence-${i}`];
      leaf.append(box, ...(isReplay ? quoted(text) : [make("span", text)]));
      return leaf;
    }),
  );
  $("check-back").hidden = at === 0;
  say("check-next", at === check.points.length - 1 ? t("See what's left") : t("Next point"));
  drawAnswer(check, at);
}

// Only what an answer changes, so the control in use keeps the focus.
function drawAnswer(check: SelfCheck, at: number): void {
  const point = check.points[at];
  const isClaimed = point.mark === "explained";
  $<HTMLFieldSetElement>("evidence").disabled = !isClaimed;
  for (const i of check.lines.keys()) $<HTMLInputElement>(`evidence-${i}`).checked = point.evidence.includes(i);
  $("evidence").classList.toggle("wanted", isClaimed && point.evidence.length === 0);
  const hint = !isClaimed ? "" : point.evidence.length === 0 ? t("Show the line that says it. If none does, it was missed.") : t("Line selected. You decide whether it supports this point.");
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
    heardNothing ? t("She heard nothing, so there is nothing to check yet")
    : isSkipped ? t("You skipped the check")
    : howMany(explained));
  say("outcome-note", `${heardNothing || isSkipped ? "" : `${t("By your own marks.")} `}${isReplay ? t("Nothing here checked whether their lines are right.") : t("Nothing here checked whether your lines are right.")}`);

  const steps = before ? sinceLastTime(before, check) : null;
  $("findings").replaceChildren(
    ...check.points.map((point, i) => {
      const mark = settledMark(point);
      const item = make("li", "", mark ?? "open");
      const kolam = shape("svg", { class: "kolam", "aria-hidden": "true" });
      drawKolam(kolam, [mark ?? "open"]);
      const body = make("div");
      const step = steps?.[i];
      const now = mark ? markedNow(mark, isReplay) : t("Not marked.");
      const said = step?.closed ? t("Newly marked as explained.") : step?.before ? `${now} ${markedBefore(step.before)}` : now;
      body.append(make("p", t(point.text), "point-text"), make("p", said, "mark"));
      for (const line of point.evidence) {
        const leaf = make("p", "", "leaf");
        leaf.append(...(isReplay ? quoted(check.lines[line]) : [check.lines[line]]));
        body.append(leaf);
      }
      item.append(kolam, body);
      return item;
    }),
  );
  $<HTMLAnchorElement>("source").href = round.card.source_url;

  const missing = toRevisit(check).length;
  const isRecognised = recognitionOf(round).result === "recognised";
  const again = !isReplay && (missing > 0 || !isRecognised);
  const onceMore = missing === 0 || heardNothing || isSkipped ? t("Explain it again") : missing === 1 ? t("Explain it again with that point") : missing === 2 ? t("Explain it again with those two points") : t("Explain it again with all three points");
  say("same-card", isReplay ? t("Watch it again") : onceMore);
  say("new-card", isReplay ? t("Your turn: take a card") : t("Take a new card"));
  $("same-card").classList.toggle("main", again);
  $("new-card").classList.toggle("main", !again);
  $("same-card").hidden = !isOpen && !isReplay;
  $("new-card").hidden = !isOpen;

  const { wrongGuesses } = recognitionOf(round);
  const comparison = comparisonFor(round.card.id, wrongGuesses);
  $("mix-up").hidden = comparison === null;
  if (comparison === null) return;
  const other = comparison.cards.find((id) => id !== round.card.id)!;
  buildComparison($("mix-up"), comparison, wrongGuesses.includes(other) ? t("She took it for {other} on the way", { other: nameOf(other) }) : t("Easy to mix up with {other}", { other: nameOf(other) }), nameOf);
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
    if (point.mark === null) say("check-hint", t("Choose one of the three first."));
    $("check-hint").classList.add("asked");
  });
  $("check-back").addEventListener("click", () => open && go(open.at - 1));
  $("check-skip").addEventListener("click", () => {
    conclude();
    $("outcome-title").focus();
  });
}
