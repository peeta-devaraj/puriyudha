// The language parts of the Chrome check. In "words" the translations are made by the real
// script, with Sarvam pretended, in a throwaway copy of the game. So whatever still shows
// English words on the page is a text that somebody forgot to translate. "translated" plays
// the same with the real translations, because real words have other lengths.
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LANGUAGES } from "../src/core/languages.ts";
import type { Card } from "../src/core/types.ts";
import type { online } from "./browser-online.ts";
import { NOT_APPROVED } from "./browser-online.ts";
import { main } from "./languages.ts";
import { pretendTranslator } from "./pretend-translator.ts";

export async function copyWithWords(root: string): Promise<string> {
  const copy = mkdtempSync(join(tmpdir(), "puriyudha-words-"));
  for (const folder of ["public", "src", "fixtures"]) cpSync(join(root, folder), join(copy, folder), { recursive: true });
  rmSync(join(copy, "public", "words"), { recursive: true, force: true }); // the real ones, if there are any
  const { receipt } = JSON.parse(readFileSync(join(root, "fixtures", "recorded-round.json"), "utf8"));
  cpSync(join(root, "receipts", receipt), join(copy, "receipts", receipt));
  const env = { SARVAM_API_KEY: "made-up-key-for-the-check", LANGUAGES_BUDGET_INR: "60" };
  const code = await main(["--live", "--model", "mayura:v1"], { root: copy, env, fetchImpl: pretendTranslator(), source: "fake", print: () => {}, sleep: async () => {} });
  if (code !== 0) throw new Error("The pretend translations were not made");
  return copy;
}

type Tools = Parameters<typeof online>[0] & { deck: readonly Card[] };
export async function inLanguages({ cdp, look, until, press, text, focused, tabTo, click, tell, size, requests, heard, host, deck, ...rest }: Tools, part: "words" | "translated"): Promise<void> {
  const check: Tools["check"] = (name, ...more) => rest.check(name.replace(/^words:/, `${part}:`), ...more);
  const shoot: Tools["shoot"] = (name, ...more) => rest.shoot(part === "words" ? name : `real-${name}`, ...more);
  const home = host.web.origin;
  const visit = async (address: string) => {
    await cdp("Page.navigate", { url: `${home}${address}` });
    await until('document.body?.dataset.view === "home"', `the first screen of ${address}`);
  };
  const seen = (id: string) => look(`document.getElementById("${id}").checkVisibility()`);
  // Every English word a player could read or hear read out, apart from what is said to be English.
  const allowed = [...deck.map(({ name_en }) => name_en), ...deck.flatMap(({ forbidden }) => forbidden), "sarvam-prism", "Sarvam", "Prism", "Claude", "Cloudflare", "Puriyudha", "English"].map((name) => name.toLowerCase());
  const leftOver = async (): Promise<string[]> => {
    const shown: string[] = await look(`(() => {
      const found = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const parent = walk.currentNode.parentElement;
        if (parent.closest("[lang=en], script, style") || !(parent.checkVisibility() || parent.closest("#live"))) continue;
        found.push(walk.currentNode.data);
      }
      for (const node of document.querySelectorAll("[aria-label], [title], [placeholder]")) if (node.checkVisibility()) found.push(...["aria-label", "title", "placeholder"].map((name) => node.getAttribute(name) ?? ""));
      return found;
    })()`);
    return shown.filter((words) => /[a-z]{2}/i.test([...allowed, commit].reduce((rest, name) => rest.replaceAll(name, ""), words.toLowerCase().replace(/\bai\b/g, ""))));
  };
  const commit = JSON.parse(await (await fetch(`${home}/game.json`)).text()).replay.commit.slice(0, 7);
  const complete = async (where: string) => {
    const words = await leftOver();
    check(`words: nothing is left in English ${where}`, words.length === 0, words.join(" | "));
  };
  const state = (name: string) => until(`document.getElementById("state").dataset.state === "${name}"`, name);

  // ---- Choosing a language, with live play closed as on the public site ----
  const settings = { ...host.world.env };
  host.world.restart(NOT_APPROVED);
  await size(390, 844, true);
  await visit("/");
  const current = () => look('document.querySelector("#language-list [aria-current]").textContent');
  check("words: the first screen is in English and shows the languages", (await current()) === "English" && (await seen("language-list")) && !(await seen("translated")) && (await look("document.documentElement.lang")) === "en", await current());
  const offered = await look('[...document.querySelectorAll("#language-list a")].map((a) => a.textContent + " " + a.lang + " " + a.getAttribute("href"))');
  check("words: it lists English and ten Indian languages, each in its own letters", offered.join() === ["English en /", ...LANGUAGES.map(({ id, name }) => `${name} ${id} /?lang=${id}`)].join(), offered);
  await shoot("phone-languages");
  const row = () => look(`(() => {
    const list = document.getElementById("language-list"), links = [...list.querySelectorAll("a")].map((a) => a.getBoundingClientRect());
    const title = document.querySelector(".sign").getBoundingClientRect();
    return { tall: Math.min(...links.map((r) => r.height)), wide: Math.min(...links.map((r) => r.width)), seen: links.filter((r) => r.left >= 0 && r.right <= innerWidth).length, cut: links.some((r) => r.left < innerWidth && r.right > innerWidth),
      covers: list.getBoundingClientRect().bottom > title.top, page: document.scrollingElement.scrollWidth - innerWidth };
  })()`);
  const phone = await row();
  check("words: on a phone the languages are easy to hit, clear of the title, and a cut-off name shows that there are more", phone.tall >= 44 && phone.wide >= 44 && phone.seen >= 4 && phone.cut && !phone.covers && phone.page <= 0, phone);
  await size(1024, 768);
  const laptop = await row();
  check("words: on a laptop all eleven are in view", laptop.seen === 11 && !laptop.covers && laptop.page <= 0, laptop);
  await size(390, 844, true);
  await look('document.activeElement?.blur()');
  for (let i = 0; i < 6 && (await look("document.activeElement.lang")) !== "hi"; i++) await press("Tab");
  await press("Enter");
  await until('document.documentElement.lang === "hi" && document.body.dataset.view === "home"', "the page in Hindi");
  check("words: with the keyboard alone, the page is in Hindi, and its address says so", (await look("location.pathname + location.search")) === "/?lang=hi" && (await current()) === "हिन्दी" && (await seen("translated")), await look("location.href"));

  // ---- The whole recorded round ----
  await complete("on the first screen");
  check("words: she has no voice here, because she was recorded in English", !(await seen("aloud")) && !(await seen("aloud-note")));
  const tile = await look('(() => { const e = document.querySelector("#tile-stack .tamil"); return e.lang + " " + e.textContent; })()');
  check("words: the ideas keep their English names, spelled out in Hindi letters", tile === "hi स्टैक" && (await look('document.querySelector("#tile-stack .name").textContent')) === "Stack", tile);
  await shoot("phone-hindi-1-start");
  await click("watch");
  await complete("before the first line");
  const banner = await text("banner");
  check("words: the date is written in Hindi, with the digits used here", banner.includes("25 दिसंबर 2026"), banner);
  await click("next");
  await state("wrong");
  await complete("after the first line");
  const said = await look('[...document.querySelectorAll("#spoken span")].map((e) => (e.lang || "-") + ":" + e.textContent)');
  check("words: a recorded line shows its translation and the English that she heard", said.length === 2 && said[0].startsWith("-:") && said[1] === "en:We break a bigger problem into smaller problems that are easier to handle.", said);
  await shoot("phone-hindi-2-wrong");
  await click("decoy");
  await state("wrong");
  await complete("after the wrong choice");
  await shoot("phone-hindi-2b-wrong-line");
  await click("real");
  await state("revised");
  await complete("when she changes her mind");
  await shoot("phone-hindi-3-revised");
  await click("next");
  await state("likely");
  await click("finish");
  await until('document.body.dataset.view === "reflect"', "the look back");
  await look('document.getElementById("numbers").open = true');
  await complete("in the look back");
  await shoot("phone-hindi-4-look-back", true);
  await look('document.getElementById("check-next").click()'); // it says what is missing
  await complete("when a mark is missing");
  await click("mark-explained");
  await complete("when a line is wanted");
  await click("evidence-0");
  await complete("when a line is chosen");
  await click("check-next");
  await click("mark-missed");
  await click("check-next");
  await click("mark-unsure");
  await click("check-next");
  await until('document.getElementById("outcome").checkVisibility()', "what is left");
  await complete("in the result");
  await look('[...document.querySelectorAll("#mix-up .option")].forEach((option) => option.click())');
  await complete("in the worked example, after an answer");
  await shoot("phone-hindi-5-result", true);
  check("words: no recording was asked for, and nothing but this page's own files", !requests.some((r) => r.url.includes("/voice/")) && !requests.some((r) => r.url.endsWith("/api/believe")));

  // ---- Every language, on a phone and on a small laptop ----
  for (const { id, english } of LANGUAGES) {
    await size(360, 740, true);
    await visit(`/?lang=${id}`);
    const [lang, widePhone] = [await look("document.documentElement.lang"), await look("document.scrollingElement.scrollWidth - innerWidth")];
    const words = await leftOver();
    await click("watch");
    const day = /2026/.test(await text("banner")) && !/M\d|\d\/\d/.test(await text("banner"));
    await click("next");
    await state("wrong");
    await click("real");
    await state("revised");
    words.push(...(await leftOver()));
    const wideRound = await look("document.scrollingElement.scrollWidth - innerWidth");
    const off = await look('[...document.querySelectorAll(".word, .word .number, .tag, .bubble, button")].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).map((e) => e.textContent)');
    if (id === "ml" || part === "translated") await shoot(`phone-${english.toLowerCase()}`);
    await size(1366, 768);
    const wideLaptop = await look("document.scrollingElement.scrollWidth - innerWidth");
    const cut = await look('[...document.querySelectorAll("button, .word .name, .chip, .bubble")].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.id || e.textContent)');
    if (id === "ta") await shoot("laptop-tamil");
    check(`words: the date is written out in ${english}`, day, day);
    check(`words: ${english} is complete and fits a phone and a laptop`, lang === id && words.length === 0 && Math.max(widePhone, wideRound, wideLaptop) <= 0 && cut.length === 0 && off.length === 0, `${lang}, ${[widePhone, wideRound, wideLaptop]}, ${words.join(" | ")}, cut: ${cut}, off the screen: ${off}`);
  }

  // ---- Addresses that ask for nothing we have ----
  await visit("/?lang=fr");
  check("words: an unknown language is English", (await look("document.documentElement.lang")) === "en" && (await text("watch")) === "See her change her mind", await text("watch"));

  // ---- A round of one's own, with live play open ----
  host.world.restart(settings);
  await visit("/?lang=hi");
  await until('document.getElementById("take-card").checkVisibility()', "a card on offer");
  await complete("on the first screen of live play");
  await click("tile-stack");
  await click("remind");
  await complete("on the card");
  await click("explain");
  await complete("in the question before live play");
  await shoot("laptop-hindi-consent", true);
  await click("agree");
  await complete("before a line of one's own");
  check("words: the form says that Hindi may be typed", (await text("languages")).includes("हिन्दी"), await text("languages"));
  const before = heard.length;
  await tell("यह स्टैक में रखा जाता है", "ready");
  const struck = await text("problem");
  check("words: the idea's name in Hindi letters is not passed on", heard.length === before && struck.includes("स्टैक") && (await look('document.querySelectorAll("#lines .struck").length')) === 1, struck);
  const LINE = "जो आखिर में रखा, वही पहले निकलेगा";
  await tell(LINE, "uncertain");
  const { state: sent } = JSON.parse(heard.at(-1)!);
  check("words: a line in Hindi reaches her exactly as it was typed, and she hears nothing else", heard.length === before + 1 && JSON.stringify(sent) === JSON.stringify({ heard_so_far: [LINE] }), JSON.stringify(sent));
  const own = await look('document.querySelector("#lines li:last-child span").textContent');
  check("words: a player's own line is never translated", own === LINE, own);
  await look('document.querySelectorAll("#lines li > :first-child").forEach((e) => e.setAttribute("lang", "en"))'); // the player's words aren't ours to translate
  await complete("in a round of one's own");
  await shoot("laptop-hindi-own-round");
  await click("finish");
  await until('document.body.dataset.view === "reflect"', "the look back");
  await complete("in one's own look back");
  await click("check-skip");
  await complete("in one's own result");
  check("words: the focus is where a player expects it", (await focused()) === "outcome-title", await focused());
}
