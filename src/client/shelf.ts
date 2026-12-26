// The first screen's golu steps: twelve cards to choose from, each with the player's own marks.
import { lastTry, marksOf } from "../core/selfcheck.ts";
import type { Mark, Tries } from "../core/selfcheck.ts";
import type { Card } from "../core/types.ts";
import { t } from "../core/words.ts";
import { $, drawKolam, make, shape } from "./dom.ts";
import { spelled } from "./language.ts";
import { groupsOf } from "./stage.ts";

const inWords = (mark: Mark | "open") => ({ explained: t("explained"), missed: t("missed"), unsure: t("not sure"), open: t("not marked") })[mark];

export function buildShelf(deck: readonly Card[], choose: (card: Card) => void): void {
  $("steps").replaceChildren(
    ...groupsOf(deck).map(({ title, cards }) => {
      const step = make("section", "", "step");
      const row = make("div", "", "row");
      for (const card of cards) {
        const tile = make("button", "", "tile");
        tile.id = `tile-${card.id}`;
        tile.append(make("span", card.name_en, "name"), spelled(card), shape("svg", { class: "kolam", "aria-hidden": "true" }), make("span", "", "unseen"));
        tile.addEventListener("click", () => choose(card));
        row.append(tile);
      }
      step.append(row, make("h3", title));
      return step;
    }),
  );
}

export function drawShelf(deck: readonly Card[], tries: Tries, isOpen: boolean): void {
  for (const card of deck) {
    const tile = $<HTMLButtonElement>(`tile-${card.id}`);
    const last = lastTry(tries, card.id);
    const marks = (last ? marksOf(last) : card.key_points.map(() => null)).map((mark) => mark ?? "open");
    drawKolam(tile.querySelector("svg")!, marks);
    tile.querySelector(".unseen")!.textContent = last ? t("Your marks: {marks}", { marks: marks.map(inWords).join(", ") }) : t("Not played yet");
    tile.disabled = !isOpen;
  }
}
