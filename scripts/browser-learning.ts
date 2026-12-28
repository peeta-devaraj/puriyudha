// The learning part of the Chrome check: read a card, explain it, look back, get
// something wrong, explain it again, and start over. Offline, like the rest. The loop
// itself is one part, and the tutorial, the comparisons and the keys are the other.
import type { Card } from "../src/core/types.ts";
import { COMPARISONS } from "../src/learn/comparisons.ts";
import { asks, wait } from "./browser.ts";
import type { startBrowser } from "./browser.ts";

type Tools = Awaited<ReturnType<typeof startBrowser>> & { deck: readonly Card[]; open: () => Promise<void>; heard: readonly string[] };

const LIKE_PRECISION = "Of the ones it flagged, how many really were fish.";
const LIKE_RECALL = "How many it got out of every real one, and how many slipped away.";
const FORBIDDEN = "How many it missed."; // struck, so it can't be evidence
const UNRELATED = "The sky is painted purple on Tuesdays."; // Dot's line: it supports nothing

export async function learning(part: "loop" | "tutorial", { look, until, press, text, focused, tabTo, click, tell, shoot, snap, size, motion, check, requests, deck, open, heard }: Tools): Promise<void> {
  const recall = deck.find((card) => card.id === "recall")!;
  const view = () => look("document.body.dataset.view");
  const seen = (id: string) => look(`document.getElementById("${id}").checkVisibility()`);
  const texts = (selector: string): Promise<string[]> => look(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.textContent)`);
  const marks = () => texts("#findings .mark");
  const reads = (id: string, words: string) => until(`document.getElementById("${id}").textContent.includes(${JSON.stringify(words)})`, `${id} says ${words}`);
  const untilState = (state: string) => until(`document.getElementById("state").dataset.state === "${state}"`, state);
  const answer = async (mark: string, line?: number) => {
    await click(`mark-${mark}`);
    if (line !== undefined) await click(`evidence-${line}`);
    await click("check-next");
  };
  const choose = (box: string, option: number) => look(`document.querySelectorAll("#${box} .option")[${option}].click()`);
  const doll = () => look('(() => { const d = document.getElementById("doll"); return [d.dataset.mood, d.style.getPropertyValue("--sway"), d.style.getPropertyValue("--x"), d.style.getPropertyValue("--y"), document.getElementById("bubble").textContent, document.getElementById("aside").textContent].join("|"); })()');
  const turned = async () => Number(await look('document.getElementById("doll").style.getPropertyValue("--x")'));

  const cramped: string[] = [];
  const fits = async (where: string) => {
    const wide = await look("document.scrollingElement.scrollWidth - innerWidth");
    const small = await look('[...document.querySelectorAll("button, summary, textarea, a, .answer, #evidence .leaf")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 43.5).map((e) => e.id || e.className || e.tagName)');
    if (wide > 0 || small.length > 0) cramped.push(`${where}: ${wide} px too wide, small: ${small}`);
  };

  for (const where of part === "loop" ? (["desktop", "phone"] as const) : []) {
    const name = (step: string) => `${where}-${step}`;
    await (where === "phone" ? size(390, 844, true) : size(1280, 800));
    await open();
    const sentBefore = heard.length;
    await fits(name("first screen"));
    await shoot(name("01-first-screen"), true);

    // Read
    await click("tile-recall");
    check(`${where}: a card from the steps is that card, in both languages`, (await text("learn-name")) === "Recall" && (await text("learn-tamil")) === recall.name_ta && (await focused()) === "learn-name", await text("learn-name"));
    check(`${where}: she covers her eyes while the card is read`, (await look('getComputedStyle(document.querySelector("#doll .cover")).opacity')) === "1" && (await text("bubble")).includes("I'm not looking"));
    check(`${where}: the meaning is shown only when asked for`, !(await seen("points")));
    await click("remind");
    check(`${where}: the reminder has the three approved points and nothing else`, (await texts("#points-list li")).join() === recall.key_points.join(), await texts("#points-list li"));
    await fits(name("card"));
    await shoot(name("02-card"), true);
    await click("explain");
    check(`${where}: the reminder is gone once the round starts`, !(await seen("points")) && !(await text("round")).includes(recall.key_points[0]) && (await focused()) === "line", await focused());

    // Explain, and discover the mix-up
    await tell(LIKE_PRECISION, "wrong");
    await wait(900);
    check(`${where}: she turns to the idea she believes, wherever it is on the screen`, (await turned()) < -0.2, await turned());
    check(`${where}: a wrong guess comes with the question that would settle it`, (await text("nudge")) === "What is true of Recall but not of Precision?", await text("nudge"));
    await shoot(name("03-wrong-guess"));
    await click("hint");
    check(`${where}: the difference can be opened in the middle of the round`, (await seen("hint-box")) && (await text("hint-box")).includes("One net, two scores"));
    await choose("hint-box", 0);
    check(`${where}: a wrong answer there is explained and can be tried again`, (await text("hint-box")).includes("Not quite. More of the fish were caught") && (await look('document.querySelectorAll("#hint-box .options button:disabled").length')) === 0);
    await fits(name("difference"));
    await shoot(name("04-difference-wrong-answer"), true);
    check(`${where}: trying the example asks her nothing`, heard.length === sentBefore + 1, heard.length - sentBefore);
    await tell(FORBIDDEN, "wrong");
    await tell(LIKE_RECALL, "uncertain");
    check(`${where}: the example closes when she thinks something new`, !(await seen("hint-box")));
    const glances = new Set<string>();
    for (let i = 0; i < 16; i++) glances.add(await look('document.getElementById("doll").style.getPropertyValue("--y")')), await wait(230);
    check(`${where}: while she is torn she keeps looking from one idea to the other`, glances.size >= 2, [...glances]);
    await shoot(name("05-torn"));

    // Look back
    const asked = [heard.length, requests.length];
    await click("finish");
    check(`${where}: what she could tell and what was explained are two separate answers`, (await text("told")).includes("On the way she guessed Precision") && !/precision|%|guess/i.test(await text("self-check")), await text("self-check"));
    check(`${where}: only lines she heard can be evidence`, (await texts("#evidence-lines .leaf")).join("|") === [LIKE_PRECISION, LIKE_RECALL].join("|"), await texts("#evidence-lines .leaf"));
    await click("check-next");
    check(`${where}: no answer, no next point`, (await text("point-count")) === "Point 1 of 3" && (await text("check-hint")) === "Choose one of the three first.", await text("check-hint"));
    await click("mark-explained");
    await click("check-next");
    check(`${where}: 'I explained it' needs a line that says it`, (await text("point-count")) === "Point 1 of 3" && (await text("check-hint")).startsWith("Show the line that says it"), await text("check-hint"));
    await click("evidence-1");
    await fits(name("self-check"));
    await shoot(name("06-self-check"), true);
    await click("check-next");
    check(`${where}: the next question has the focus`, (await text("point-count")) === "Point 2 of 3" && (await focused()) === "mark-explained", await focused());
    await click("check-back");
    check(`${where}: going back keeps the answer and its line`, (await look('document.getElementById("mark-explained").checked && document.getElementById("evidence-1").checked')) === true);
    await click("check-next");
    await answer("missed");
    await answer("unsure");
    check(`${where}: explained, missed and not sure stay three different things`, (await marks()).join() === "You marked: explained.,You marked: missed.,You marked: not sure." && (await focused()) === "outcome-title", await marks());
    check(`${where}: the line is shown as the evidence`, (await texts("#findings .leaf")).join() === LIKE_RECALL, await texts("#findings .leaf"));
    check(`${where}: it says whose marks these are and that nothing checked the facts`, (await text("outcome-note")) === "By your own marks. Nothing here checked whether your lines are right.", await text("outcome-note"));
    check(`${where}: nothing in the self-check was sent anywhere`, heard.length === asked[0] && requests.length === asked[1]);

    // The pair that was mixed up: a wrong answer first, then the right one
    check(`${where}: the example is about the pair that was really mixed up`, (await text("mix-up")).startsWith("She took it for Precision on the way"), (await text("mix-up")).slice(0, 80));
    await choose("mix-up", 2);
    const wrong = await text("mix-up");
    await choose("mix-up", 1);
    const right = await text("mix-up");
    check(`${where}: a wrong answer gets a reason, and the right one shows it`, wrong.includes("Not quite. Other way round") && !wrong.includes("Look inside the net") && right.includes("Yes. 9 of the 10 fish") && right.includes("Look inside the net"));
    check(`${where}: the example says that nobody has reviewed it and that it grades nothing`, right.includes("A draft example that nobody has reviewed yet") && right.includes("doesn't grade your explanation"));
    await fits(name("outcome"));
    await shoot(name("07-what-is-left"), true);

    // Again, with what was left
    await click("same-card");
    check(`${where}: the second try starts from what was missed or unsure`, (await seen("points")) && (await texts("#points-list li")).join() === recall.key_points.slice(1).join(), await texts("#points-list li"));
    await fits(name("second card"));
    await shoot(name("08-second-try"), true);
    await click("explain");
    check(`${where}: and it goes away again, with a clean round`, !(await seen("points")) && (await texts("#lines li")).length === 0);
    await tell("Out of every real one, how many it got. It caught most, a few escaped.", "likely");
    check(`${where}: no question when she is right`, !(await seen("nudge")) && !(await seen("difference")));
    await click("finish");
    await answer("missed");
    await answer("explained", 0);
    await answer("unsure");
    check(`${where}: the second try is set beside the first, better and worse`, (await marks()).join("|") === "You marked: missed. Last time: explained.|Newly marked as explained.|You marked: not sure. Last time: not sure.", await marks());
    check(`${where}: her right guess stays separate from a missed point`, (await text("recognition")).startsWith("Yes. She ended on the right card") && (await text("outcome-title")) === "You marked one of the three points as explained", await text("outcome-title"));
    await shoot(name("09-since-last-time"), true);

    // Start over
    await click("home");
    const tile = (id: string) => look(`document.querySelector("#tile-${id} .unseen").textContent`);
    check(`${where}: the steps show the latest marks`, (await tile("recall")) === "Your marks: missed, explained, not sure" && (await tile("queue")) === "Not played yet", await tile("recall"));
    await shoot(name("10-steps-with-marks"), true);
    await click("tile-recall");
    await click("explain");
    await tell(LIKE_PRECISION, "wrong");
    await click("reset");
    check(`${where}: starting over forgets the round and keeps the marks`, (await view()) === "home" && (await tile("recall")) === "Your marks: missed, explained, not sure" && (await look('document.getElementById("line").value')) === "");
    await click("tile-recall");
    await click("explain");
    await click("finish");
    check(`${where}: with nothing said there is nothing to check`, (await text("outcome-title")).startsWith("She heard nothing") && !(await seen("self-check")), await text("outcome-title"));
    await click("home");
    check(`${where}: and an empty round changes no marks`, (await tile("recall")) === "Your marks: missed, explained, not sure");
    await open();
    check(`${where}: opening the page again forgets all of it`, (await tile("recall")) === "Not played yet");
  }

  // A line that supports nothing, given for every point. The page must not endorse it,
  // whether she guessed the card or not.
  for (const id of part === "loop" ? ["precision", "recall"] : []) {
    const guess = id === "precision" ? "a right guess" : "a wrong guess";
    await size(1280, 800);
    await open();
    await click(`tile-${id}`);
    await click("explain");
    await tell(UNRELATED, "uncertain");
    await tell(LIKE_PRECISION, id === "precision" ? "likely" : "wrong");
    await click("finish");
    const hints: string[] = [];
    for (let i = 0; i < 3; i++) {
      await click("mark-explained");
      await click("evidence-0");
      hints.push(await text("check-hint"));
      if (i === 0) await shoot(`unrelated-line-${id}-1-selected`, true);
      await click("check-next");
    }
    check(`an unrelated line, ${guess}: choosing it is only called choosing it`, hints.every((hint) => hint === "Line selected. You decide whether it supports this point."), hints);
    check(`an unrelated line, ${guess}: the headline says whose marks they are`, (await text("outcome-title")) === "You marked all three points as explained" && (await text("outcome-note")) === "By your own marks. Nothing here checked whether your lines are right.", await text("outcome-title"));
    check(`an unrelated line, ${guess}: every point says so too`, (await marks()).every((mark) => mark === "You marked: explained.") && (await texts("#findings .leaf")).join() === [UNRELATED, UNRELATED, UNRELATED].join(), await marks());
    check(`an unrelated line, ${guess}: nothing on the page praises it or says it was explained`, !/\bgood\b|well done|correct|you explained|there's a line for it/i.test(await text("reflect")), await text("reflect"));
    check(`an unrelated line, ${guess}: her guess is still told as it was`, (await text("recognition")).startsWith("Yes. She ended on the right card") === (id === "precision"), await text("recognition"));
    await shoot(`unrelated-line-${id}-2-outcome`, true);
    await click("home");
    check(`an unrelated line, ${guess}: the steps call them your marks`, (await look(`document.querySelector("#tile-${id} .unseen").textContent`)) === "Your marks: explained, explained, explained" && (await text("shelf")).includes("A closed loop is a point you marked as explained."), await text("shelf"));
  }

  const allFit = () => check(`${part}: every screen fits, with nothing too small to press`, cramped.length === 0, cramped);
  if (part === "loop") return allFit();

  // The recorded round as a tutorial, with something to get wrong
  await size(1280, 800);
  await open();
  const quiet = [heard.length, asks(requests).length];
  await click("watch");
  await shoot("tutorial-1-start");
  await click("next");
  await snap("tutorial-2-thinking");
  await untilState("wrong");
  await shoot("tutorial-3-sure-and-wrong");
  const note = () => look('document.getElementById("numbers-note").textContent'); // it is folded shut
  await click("decoy");
  check("tutorial: she gets the wrong line too, and thinks about it", (await text("spoken")).startsWith("We keep going until") && (await look('document.getElementById("doll").dataset.mood')) === "thinking" && (await look('document.getElementById("choice").hidden')) === true, await text("spoken"));
  await untilState("wrong");
  const [why, told] = [await text("caption"), await texts("#lines li")];
  check("tutorial: it makes her surer of the wrong idea, and the page says when she was asked", why.includes("even surer") && why.includes("on 28 December 2026") && (await text("bubble")) === "I still think it's Recursion." && told.length === 2 && told[0].includes("89.0%") && told[1].includes("94.2%"), [why, told]);
  check("tutorial: one line is left to try, in view and ready for the keyboard", (await look('document.getElementById("decoy").checkVisibility()')) === false && (await focused()) === "real" && (await look('document.getElementById("real").getBoundingClientRect().bottom <= innerHeight')), await focused());
  check("tutorial: a screen reader reads the explanation with the line that is left", (await look('document.getElementById(document.activeElement.getAttribute("aria-describedby"))?.textContent')) === why);
  check("tutorial: the numbers of that answer are not passed off as the recorded test", (await note()) === "As received from sarvam-prism, before rounding.", await note());
  await shoot("tutorial-4-wrong-choice");
  await fits("tutorial");
  await click("real");
  const spoken = await text("spoken");
  check("tutorial: the recorded line is shown while she thinks", spoken.startsWith("When the same smaller problem comes up again") && (await look('document.getElementById("doll").dataset.mood')) === "thinking", spoken);
  for (const [i, ms] of [650, 250, 250, 900].entries()) await wait(ms), await snap(`tutorial-5-change-of-mind-${i + 1}`);
  await untilState("revised");
  const kept = await texts("#lines li");
  check("tutorial: the wrong line is gone again, so the recorded round is as it was", kept.length === 2 && kept[0].includes("89.0%") && kept[1].includes("93.6%") && !kept.join().includes("We keep going") && (await note()).includes("test run 1"), kept);
  await click("next");
  await untilState("likely");
  await shoot("tutorial-6-end");
  await click("finish");
  check("tutorial: judging the recorded lines is about them, not about you", (await text("ask-title")) === "Now you judge: did they explain it?" && (await text("self-check")).includes("They explained it"), await text("ask-title"));
  await answer("explained", 1);
  await click("check-skip");
  check("tutorial: a half-finished check says what was not marked", (await marks()).join() === "Marked by you: explained.,Not marked.,Not marked." && (await text("outcome-title")) === "You marked one of the three points as explained", await marks());
  await click("same-card");
  check("tutorial: it can be watched again from the start", (await view()) === "round" && (await texts("#lines li")).length === 0 && (await focused()) === "next" && (await text("caption")).startsWith("The card says"), await focused());
  await click("reset");
  check("tutorial: it leaves no marks on the steps and asked nobody anything", (await texts("#steps .unseen")).every((t) => t === "Not played yet") && heard.length === quiet[0] && asks(requests).length === quiet[1], [await texts("#steps .unseen"), heard.length - quiet[0], asks(requests).slice(quiet[1]).map((r) => r.url)]);

  // She can't know which card it is: the same line gets the same doll, right or wrong
  const dolls: string[] = [];
  for (const id of ["precision", "recall"]) {
    await open();
    await click(`tile-${id}`);
    await click("explain");
    await tell(LIKE_PRECISION, id === "precision" ? "likely" : "wrong");
    await wait(1_200);
    dolls.push(await doll());
  }
  check("she reacts the same to the same words, whether her guess is right or wrong", dolls[0] === dolls[1] && dolls[0].startsWith("sure|"), dolls);

  // Every comparison opens, answers and draws, on the smaller screen
  await size(390, 844, true);
  for (const comparison of COMPARISONS) {
    await open();
    await click(`tile-${comparison.cards[0]}`);
    await click("explain");
    await tell("Words with no cue in them.", "uncertain");
    await click("finish");
    await click("check-skip");
    await choose("mix-up", comparison.options.findIndex((option) => option.isRight));
    const pictures = await look('(() => { const seen = []; for (let i = 0; i < 4; i++) { const all = document.querySelectorAll("#mix-up .buttons button"); all[i % all.length].click(); seen.push(document.querySelector("#mix-up .picture + p").textContent); } return new Set(seen).size; })()');
    check(`comparison ${comparison.id}: it answers, and there is something to try`, (await text("mix-up")).includes(`Yes. ${comparison.options.find((option) => option.isRight)!.why}`) && pictures >= 2, pictures);
    await fits(`comparison ${comparison.id}`);
    await shoot(`phone-comparison-${comparison.id}`, true);
  }
  await click("home");
  await click("tile-loop");
  await click("explain");
  await tell("Words with no cue in them.", "uncertain");
  await click("finish");
  await click("check-skip");
  check("a card without a look-alike shows no example", !(await seen("mix-up")));
  allFit();

  // The whole check with keys alone
  await size(1280, 800);
  await open();
  await tabTo("tile-stack");
  await press("Enter");
  await tabTo("explain");
  await press("Enter");
  await tell("The last one in is on top of the pile, and it is the most recent.", "likely");
  await tabTo("finish");
  await press("Enter");
  await tabTo("mark-explained");
  await press("Space");
  await tabTo("evidence-0");
  await press("Space");
  await tabTo("check-next");
  await press("Enter");
  await press("ArrowDown"); // from "explained" to "missed"
  await tabTo("check-next");
  await press("Enter");
  await press("Space");
  await press("ArrowDown");
  await press("ArrowDown");
  await tabTo("check-next");
  await press("Enter");
  check("keyboard only: the self-check from start to end", (await marks()).join() === "You marked: explained.,You marked: missed.,You marked: not sure.", await marks());

  // Without movement: no pause, no glances, and every word is still there
  await motion("reduce");
  await open();
  await click("watch");
  const from = Date.now();
  await click("next");
  await untilState("wrong");
  const took = Date.now() - from;
  const poses = new Set<string>();
  for (let i = 0; i < 6; i++) poses.add(await doll()), await wait(200);
  check("reduced motion: the recorded round has no pause and she stays still", took < 700 && poses.size === 1, `${took} ms, ${poses.size} poses`);
  await reads("caption", "She sounds sure, and she's wrong");
  await motion("no-preference");
}
