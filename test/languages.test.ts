// The game in ten languages: that no text is forgotten, what is sent to be translated and
// what that may cost, and that a translation is used only when it can be right. Sarvam is
// always faked. Whether a translation reads well is for a person who speaks the language.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { onlineFiles } from "../scripts/build-online.ts";
import { main } from "../scripts/languages.ts";
import type { LanguageDependencies } from "../scripts/languages.ts";
import { pretend, pretendTranslator } from "../scripts/pretend-translator.ts";
import { admitLines as admit } from "../src/core/guard.ts";
import { LANGUAGES } from "../src/core/languages.ts";
import type { Card } from "../src/core/types.ts";
import { fill, inARow, t, useWords } from "../src/core/words.ts";
import { CHAT_MAX_TOKENS_OUT, CHAT_MODEL, LANGUAGES_MAX_BUDGET_INR, TRANSLATE_MODELS } from "../src/settings.ts";
import { speakMicroInr } from "../src/speech/her-voice.ts";
import { CLIENT_FILES, createHandler } from "../src/web/handler.ts";
import { everyText, HER_LINES, losesName, noteOn, NOTES, problemWith } from "../src/words/catalogue.ts";
import { readLanguage, reserveWords, spentOnWords, translations, wordPaths } from "../src/words/store.ts";
import { buildChatRequest, buildTranslateRequest, inQuestions, mostTokensOut } from "../src/words/translate.ts";
import { deck, failure, KEY, PROJECT, readJson, tempFolder } from "./helpers.ts";

const [MODEL] = TRANSLATE_MODELS;
const HINDI = LANGUAGES[0];
const texts = everyText(PROJECT, deck, CLIENT_FILES);
const sentences = texts.filter(({ isSaid }) => isSaid); // for the translation model
const read = (path: string) => readFileSync(join(PROJECT, path), "utf8");
const spellings = readJson(join(PROJECT, "src", "decks", "names.json")) as Record<string, Record<string, string[]>>;

type Sent = { url: string; body: Record<string, any>; key: string };
function office(answer: (sent: Sent, number: number, normal: () => Promise<Response>) => Response | Promise<Response> = (_, __, normal) => normal(), env: Record<string, string> = {}) {
  const root = tempFolder();
  for (const folder of ["public", "src", "fixtures"]) cpSync(join(PROJECT, folder), join(root, folder), { recursive: true, filter: (path) => !/[\\/]public[\\/](voice|words)/.test(path) });
  const receipt = readJson(join(PROJECT, "fixtures", "recorded-round.json")).receipt;
  cpSync(join(PROJECT, "receipts", receipt), join(root, "receipts", receipt));
  const [sent, printed]: [Sent[], string[]] = [[], []];
  const normal = pretendTranslator();
  let now = Date.parse("2026-12-26T18:00:00+05:30");
  const deps: LanguageDependencies = {
    root,
    env: { SARVAM_API_KEY: KEY, LANGUAGES_BUDGET_INR: "60", ...env },
    source: "fake",
    print: (line) => void printed.push(line),
    now: () => now,
    sleep: async (ms) => void (now += ms),
    fetchImpl: (async (url: string, init: RequestInit) => {
      const one = { url, body: JSON.parse(String(init.body)), key: new Headers(init.headers).get("api-subscription-key")! };
      sent.push(one);
      return answer(one, sent.length, () => normal(url, init) as Promise<Response>);
    }) as unknown as typeof fetch,
  };
  return { root, sent, printed, deps, run: (...argv: string[]) => main(argv, deps) };
}
const isSentence = ({ url }: Sent) => url.endsWith("/translate");
const asked = ({ body }: Sent) => JSON.parse(body.messages[1].content) as { number: number; text: string; note?: string }[];

// ---- No text is forgotten ----

test("every text the program shows is written where the list of texts finds it", () => {
  // A call without a text in quotes shows a text from the data. These are on the list, see everyText.
  const fromData = ["PROVENANCE_NOTES[provenance]", "beat.caption", "beat.next", "point", "OTHER_LINE, { day: dayOf(game.replay.other.asked_at) }", "rules[i]", "option.text", "option.why", "title", "scene", "question", "line", "point.text", "node.textContent!", 'node.getAttribute("aria-label")!'];
  for (const path of CLIENT_FILES) {
    const calls = [...read(path).replace(/^\s*(\/\/|export const t = ).*$/gm, "").matchAll(/(?<![\w.$])t\((?!")((?:[^()]|\([^()]*\))*)\)/g)].map(([, inside]) => inside);
    for (const inside of calls) assert.ok(fromData.includes(inside), `${path}: t(${inside})`);
  }
});
test("every text on the page is marked for translation, apart from the parts that are only there in English", () => {
  const html = read("public/index.html");
  const onlyInEnglish = [...html.matchAll(/<(\w+)([^>]*)>([^<]+)/g)].filter(([, , marks, words]) => /[a-z]{2}/i.test(words) && !marks.includes("data-t")).map(([, , , words]) => words.trim());
  assert.deepEqual(onlyInEnglish.map((words) => words.slice(0, 30)), ["Puriyudha?", "English", "Puriyudha?", "Her voice is an AI voice, reco", "Stop", "Cancel", "Is this what you said? Fix it ", "Yes, tell her this", "Throw it away", "Speak in English", "Experimental, and not tested w"]);
  assert.match(read("src/client/app.ts"), /game\.microphone &&= inEnglish\(\)/); // so the last seven never show in another language
});
test("the first screen lists every language, in its own letters, before any script runs", () => {
  const listed = [...read("public/index.html").matchAll(/<li><a href="([^"]+)" lang="(\w+)" hreflang="(\w+)">([^<]+)<\/a><\/li>/g)].map(([, ...parts]) => parts);
  assert.deepEqual(listed, [["/", "en", "en", "English"], ...LANGUAGES.map(({ id, name }) => [`/?lang=${id}`, id, id, name])]);
});
test("the list holds what she says, the recorded round, the key points and the worked examples", () => {
  const list = texts.map(({ english }) => english);
  for (const one of ["Is it {name}?", "We break a bigger problem into smaller problems that are easier to handle.", "Take a card", "Likely concept", ...deck.flatMap(({ key_points }) => key_points)]) assert.ok(list.includes(one), one);
  assert.equal(new Set(list).size, list.length);
  assert.deepEqual(sentences.map(({ english }) => english.slice(0, 14)), ["We keep going ", "We break a big", "When the same ", "So we avoid do"]);
  assert.ok(texts.filter(({ isHers }) => isHers).length > 9 && sentences.every(({ isHers, english }) => !isHers && !english.includes("{")));
  assert.ok(CLIENT_FILES.includes(HER_LINES));
});
test("every note belongs to a text that exists", () => assert.deepEqual(Object.keys(NOTES).filter((english) => !texts.some((text) => text.english === english)), []));

// ---- Showing a text ----

test("a text shows in the chosen language, with its parts filled in, and in English when there is none", () => {
  assert.equal(t("Is it {name}?", { name: "Stack" }), "Is it Stack?");
  useWords({ "Is it {name}?": "क्या यह {name} है?", "{one} and {other}": "{one} और {other}" });
  try {
    assert.equal(t("Is it {name}?", { name: "Stack" }), "क्या यह Stack है?");
    assert.equal(inARow(["Stack", "Queue"]), "Stack और Queue");
    assert.equal(t("Take a card"), "Take a card");
    assert.equal(t("constructor"), "constructor"); // not something every object has
  } finally {
    useWords({});
  }
  assert.equal(fill("{a} {b} {c}", { a: "{b}", b: 2 }), "{b} 2 {c}"); // what is filled in is not filled in again
});

// ---- Which translations can be right ----

for (const [what, english, translated, problem] of [
  ["a good one", "Is it {name}?", "क्या यह {name} है?", null],
  ["a number only in digits", "{left} lines left", "{left} वाक्य बाकी", null],
  ["nothing", "Back", " ", /empty/],
  ["still English", "Take a card", "Take a card", /no letters/],
  ["other letters", "Take a card", "একটা কার্ড নিন", /no letters/],
  ["a lost part", "Is it {name}?", "क्या यह है?", /parts/],
  ["a translated part", "Is it {name}?", "क्या यह {नाम} है?", /parts/],
  ["a doubled part", "Is it {name}?", "{name}? क्या यह {name} है?", /parts/],
  ["a loose bracket", "Back", "पीछे}", /parts/],
  ["the names it should keep", "Precision went up, recall went down", "Precision बढ़ा, recall घटा", null],
  ["English in between", "Each call works on a smaller version of the problem", "हर call problem के छोटे version पर काम करती है", /English letters/],
  ["other numbers", "Recall went from 40% to 90%.", "Recall 40% से 50% हो गया।", /number is missing/],
  ["half of it lost", "Look at the whole pond. How much of its fish is in the net?", "तालाब", /too short/],
  ["tags", "Back", "<b>पीछे</b>", /tags/],
  ["two lines", "Back", "पीछे\nजाएँ", /line breaks/],
  ["a stutter", "Back", "पपपपपपपप", /stutters/],
  ["English only spelled in its letters", "They missed it", "दे मिस्ड इट", /not a translation/],
  ["words that are used in both", "The round", "राउंड का कार्ड", null],
  ["an essay", "Back", "पीछे जाने के लिए ".repeat(5), /too long/],
] as const) {
  test(`a translation with ${what}`, () => (problem === null ? assert.equal(problemWith(english, translated, "Devanagari"), null) : assert.match(problemWith(english, translated, "Devanagari")!, problem)));
}

test("the names that the second model has to keep are looked for, whole and in any case", () => {
  assert.deepEqual(["Recall बढ़ा, precision घटा", "रिकॉल बढ़ा, precision घटा", "पानी"].map((text) => losesName("Recall went up, precision went down", text)), [false, true, true]);
  assert.equal(losesName("Items are recalled in a loop", "पानी"), false);
});

// ---- What is sent ----

test("a sentence is sent with its language and nothing else. Hers say that a woman speaks", () => {
  const [hers, caption] = [texts.find(({ english }) => english === "Is it {name}?")!, sentences[0]];
  assert.deepEqual(JSON.parse(buildTranslateRequest(hers, HINDI, MODEL)), { input: "Is it {name}?", source_language_code: "en-IN", target_language_code: "hi-IN", model: "mayura:v1", mode: "modern-colloquial", speaker_gender: "Female" });
  assert.deepEqual(JSON.parse(buildTranslateRequest(caption, LANGUAGES[9], "sarvam-translate:v1")), { input: caption.english, source_language_code: "en-IN", target_language_code: "od-IN", model: "sarvam-translate:v1", mode: "formal" });
});
test("labels are sent together, each with what it is for, without billed thinking", () => {
  const labels = [{ english: "Back", isSaid: false, isHers: false }, { english: "{left} lines left", isSaid: false, isHers: false }];
  const { messages, model, reasoning_effort, response_format, max_tokens, ...rest } = JSON.parse(buildChatRequest(labels, HINDI, ["Stack"]));
  assert.deepEqual([model, reasoning_effort, Object.keys(rest)], ["sarvam-105b", null, ["temperature"]]);
  assert.deepEqual(JSON.parse(messages[1].content), [{ number: 1, text: "Back", note: NOTES.Back }, { number: 2, text: "{left} lines left", note: NOTES["{left} lines left"] }]);
  assert.ok(messages[0].content.includes("into Hindi (हिन्दी)") && messages[0].content.includes("Stack, Sarvam") && messages[0].content.includes("Always say आप") && max_tokens < 1_000);
  assert.deepEqual(response_format.json_schema.schema.properties.translations.items.required, ["number", "english", "translation"]);
});
test("a text brings along what it belongs to, and the sense of a word that went wrong", () => {
  const note = (english: string) => noteOn(texts.find((text) => text.english === english)!, "ta");
  assert.match(note("Is it {name}?")!, /feminine/);
  assert.equal(note("A base case stops the calls"), "a fact about Recursion");
  assert.match(note("Bangle 1 and person 1")!, /ticket counter.*வளையல்/s);
  assert.match(note("The newest leaves first. In and out at the same end.")!, /to go away/);
  assert.match(note("Your marks: {marks}")!, /not grades/);
  assert.equal(note("Small net"), undefined);
});
test("a text that is asked for again says what was wrong with the last answer", async () => {
  const { sent, run } = office(async (one, _, normal) => {
    const json = await (await normal()).json();
    if (isSentence(one) || asked(one).some(({ note }) => note?.includes("could not be used"))) return Response.json(json);
    const translations = JSON.parse(json.choices[0].message.content).translations.map((entry: any) => ({ ...entry, translation: entry.translation.replace("recursion", "क") }));
    return Response.json({ ...json, choices: [{ message: { content: JSON.stringify({ translations }) } }] });
  });
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 0);
  assert.ok(sent.filter((one) => !isSentence(one)).flatMap(asked).some(({ text, note }) => text === "Plain recursion" && note!.endsWith("could not be used, because a name that stays in English letters was changed")));
});
test("no question asks for a longer answer than Sarvam gives, and no text is lost between two", () => {
  const labels = texts.filter(({ isSaid }) => !isSaid);
  const questions = inQuestions(labels);
  assert.deepEqual(questions.flat(), labels);
  assert.ok(questions.every((question) => question.length <= 10 && mostTokensOut(question) <= CHAT_MAX_TOKENS_OUT));
});
test("a full run sends every text once in each language, and nothing but the game's texts", async () => {
  const { sent, run, root, printed } = office();
  assert.equal(await run("--live", "--model", MODEL), 0);
  const [single, questions] = [sent.filter(isSentence), sent.filter((one) => !isSentence(one))];
  assert.equal(single.length, sentences.length * 10);
  assert.equal(questions.flatMap(asked).length, (texts.length - sentences.length) * 10);
  const known = new Set(texts.map(({ english }) => english));
  assert.ok(single.every(({ body }) => known.has(body.input)) && questions.flatMap(asked).every(({ text }) => known.has(text)));
  assert.ok(sent.every(({ key, url }) => key === KEY && url.startsWith("https://api.sarvam.ai/")) && !printed.join("\n").includes(KEY));
  assert.deepEqual([...translations(root, deck, CLIENT_FILES).keys()], LANGUAGES.map(({ id }) => id));
  assert.equal(spentOnWords(root).attempts, sent.length);
  // The same command again has nothing left to ask.
  assert.equal(await run("--live", "--model", MODEL), 0);
  assert.equal(spentOnWords(root).attempts, sent.length);
});

// ---- What may be sent, and what it may cost ----

test("without --live nothing is sent, whatever the environment says", async () => {
  const { sent, run, printed, root } = office();
  assert.equal(await run(), 0);
  assert.match(printed.join("\n"), /DRY RUN.*Languages ready for the game: 0 of 10/s);
  assert.deepEqual([sent.length, existsSync(wordPaths(root).ledger), existsSync(wordPaths(root).folder)], [0, false, false]);
});
for (const [what, argv, env] of [
  ["no key", ["--live", "--try"], { SARVAM_API_KEY: "" }],
  ["no limit", ["--live", "--try"], { LANGUAGES_BUDGET_INR: "" }],
  ["a limit above the most allowed", ["--live", "--try"], { LANGUAGES_BUDGET_INR: String(LANGUAGES_MAX_BUDGET_INR + 1) }],
  ["a model that is not on the list", ["--live", "--model", "sarvam-30b"], {}],
  ["a language that is not on the list", ["--live", "--model", MODEL, "--only", "hi,fr"], {}],
  ["both ways at once", ["--live", "--try", "--model", MODEL], {}],
  ["neither way", ["--live"], {}],
  ["a model but no --live", ["--model", MODEL], {}],
] as const) {
  test(`refused, with nothing sent: ${what}`, async () => {
    const { sent, run } = office(undefined, env);
    assert.deepEqual([await run(...argv), sent.length], [2, 0]);
  });
}
test("trying the models makes samples, away from the game", async () => {
  const { sent, run, root } = office();
  assert.equal(await run("--live", "--try"), 0);
  const samples = readJson(wordPaths(root).samples);
  assert.deepEqual([sent.length, samples.length, new Set(sent.map(({ body }) => body.model)).size, existsSync(wordPaths(root).folder)], [8, 8, 2, false]);
});
test("the limit holds across runs, a failed attempt counts in full, and finished work is kept", async () => {
  const price = sentences.slice(0, 3).reduce((sum, { english }) => sum + speakMicroInr(english), 0);
  const { sent, run, root, printed } = office((_, number, normal) => (number === 1 ? Response.json({}) : normal()), { LANGUAGES_BUDGET_INR: String(price / 1_000_000) });
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 1);
  assert.match(printed.join("\n"), /Stopped: Limit reached: local_budget/);
  assert.ok(spentOnWords(root).microInr <= price && sent.length >= 2 && spentOnWords(root).attempts === sent.length);
  assert.equal(Object.keys(readLanguage(root, "hi")!.words).length, sent.length - 1);
  const before = sent.length;
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 1);
  assert.ok(spentOnWords(root).microInr <= price && sent.length <= before + 1);
});
test("a refused key stops everything at once. Three failures in a row do too", async () => {
  const refused = office(() => failure(403));
  assert.equal(await refused.run("--live", "--model", MODEL), 1);
  assert.ok(refused.sent.length <= 4); // the ones that were already on their way
  const broken = office(() => Response.json({}));
  assert.equal(await broken.run("--live", "--model", MODEL), 1);
  assert.ok(broken.sent.length <= 6);
  assert.match(broken.printed.join("\n"), /failures in a row/);
});
test("what she says, and a sentence the first model spoils, goes to the other model", async () => {
  const { sent, run, root } = office((one, _, normal) => (isSentence(one) && one.body.input === sentences[0].english ? Response.json({ translated_text: "Sorry" }) : normal()));
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 0);
  const { words, source } = readLanguage(root, "hi")!;
  assert.deepEqual([words["Is it {name}?"].by, words[sentences[0].english].by, words[sentences[1].english].by, source], [CHAT_MODEL, CHAT_MODEL, MODEL, "fake"]);
  assert.equal(sent.filter(isSentence).length, sentences.length);
});
// This happened in the first real run, and every translation looked fine on its own.
for (const [what, spoil] of [
  ["left out and the rest moved up", (list: any[]) => list.slice(1).map((entry, i) => ({ ...entry, number: i + 1 }))],
  ["moved up beside the wrong English", (list: any[]) => list.map((entry, i) => ({ ...entry, english: list[(i + 1) % list.length].english }))],
  ["given twice", (list: any[]) => [...list, ...list]],
] as const) {
  test(`a list with translations ${what} is not used, and those texts are asked for again`, async () => {
    let spoiled: string[] = [];
    const { sent, run, root } = office(async (one, _, normal) => {
      if (isSentence(one) || spoiled.length > 0) return normal();
      spoiled = asked(one).map(({ text }) => text);
      const json = await (await normal()).json();
      return Response.json({ ...json, choices: [{ message: { content: JSON.stringify({ translations: spoil(JSON.parse(json.choices[0].message.content).translations) }) } }] });
    });
    assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 0);
    const { words } = readLanguage(root, "hi")!;
    for (const english of spoiled) assert.equal(words[english].text, pretend(english, HINDI));
    const again = sent.filter((one) => !isSentence(one)).flatMap(asked).map(({ text }) => text);
    assert.ok(spoiled.length > 1 && spoiled.every((english) => again.filter((text) => text === english).length === 2));
  });
}
test("when Sarvam says how many tokens it took, that counts instead of the most it could have been", async () => {
  const { sent, run, root } = office();
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 0);
  const questions = sent.filter((one) => !isSentence(one)).length;
  const each = Math.ceil((1_000 * 10 + 500 * 25) * 1.25);
  assert.deepEqual(spentOnWords(root), { attempts: sent.length, microInr: sentences.reduce((sum, { english }) => sum + speakMicroInr(english), 0) + questions * each });
});
test("a file asks it to stop, and nothing more is sent", async () => {
  const { sent, run, root, printed } = office((_, number, normal) => {
    if (number === 5) {
      mkdirSync(join(root, "dist"), { recursive: true });
      writeFileSync(wordPaths(root).stop, "");
    }
    return normal();
  });
  assert.equal(await run("--live", "--model", MODEL), 1);
  assert.ok(sent.length < 10);
  assert.match(printed.join("\n"), /Stopped: asked to/);
});
for (const [what, reply] of [
  ["an answer that was cut off", { choices: [{ message: { content: "{}" }, finish_reason: "length" }] }],
  ["an answer that is not JSON", { choices: [{ message: { content: "Sure! Here it is" }, finish_reason: "stop" }] }],
  ["no answer", {}],
] as const) {
  test(`labels: ${what} is not used`, async () => {
    const { run, root, printed } = office((one, _, normal) => (isSentence(one) ? normal() : Response.json(reply)));
    assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 1);
    assert.equal(Object.keys(readLanguage(root, "hi")!.words).length, sentences.length);
    assert.match(printed.join("\n"), /Not complete: Hindi/);
    assert.equal(translations(root, deck, CLIENT_FILES).size, 0);
  });
}
test("a lost or changed spending record stops the next run before anything is sent", async () => {
  for (const damage of [(path: string) => writeFileSync(path, ""), (path: string) => writeFileSync(path, readFileSync(path, "utf8").replace('"micro_inr":', '"micro_inr":1'))]) {
    const { sent, run, root } = office();
    for (let i = 0; i < 2; i++) reserveWords(root, { attempts: 5, budgetMicroInr: 100 }, { language: "hi", model: MODEL, texts: 1, micro_inr: 5 }, 0);
    damage(wordPaths(root).ledger);
    assert.deepEqual([await run("--live", "--model", MODEL), sent.length], [2, 0]);
  }
  const { sent, run, root } = office();
  mkdirSync(wordPaths(root).folder, { recursive: true }); // translations, but no record of what they cost
  assert.deepEqual([await run("--live", "--model", MODEL), sent.length], [2, 0]);
});

// ---- Serving it ----

test("both servers offer the complete languages only, and hand out their words", async () => {
  const { run, root } = office();
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi,ta"), 0);
  const tamil = readJson(wordPaths(root).file("ta"));
  delete tamil.words["Take a card"];
  writeFileSync(wordPaths(root).file("ta"), JSON.stringify(tamil));
  const files = onlineFiles(root);
  assert.deepEqual(JSON.parse(String(files.get("game.json"))).languages, ["hi"]);
  assert.deepEqual([...files.keys()].filter((name) => name.startsWith("words/")), ["words/hi.json"]);
  const { words, names } = JSON.parse(String(files.get("words/hi.json")));
  assert.deepEqual([words["Take a card"], names.stack[0], Object.keys(words).length], [pretend("Take a card", HINDI), "स्टैक", texts.length]);
});
test("a text whose English changed is not shown in its old translation", async () => {
  const { run, root } = office();
  await run("--live", "--model", MODEL, "--only", "hi");
  const path = join(root, "public", "index.html");
  writeFileSync(path, readFileSync(path, "utf8").replace(">Take a card<", ">Pick a card<"));
  assert.equal(translations(root, deck, CLIENT_FILES).size, 0);
  assert.equal(await run("--live", "--model", MODEL, "--only", "hi"), 0);
  assert.ok("Pick a card" in readLanguage(root, "hi")!.words && !("Take a card" in readLanguage(root, "hi")!.words));
});
test("what comes with the game was made by Sarvam, not by a test", () => {
  const { folder } = wordPaths(PROJECT);
  for (const name of existsSync(folder) ? readdirSync(folder) : []) assert.equal(readJson(join(folder, name)).source, "live", name);
});

// ---- The names stay off limits in every language ----

test("every idea has its name in the letters of every language", () => {
  for (const { id, script } of LANGUAGES.filter(({ id }) => id !== "ta")) {
    assert.deepEqual(Object.keys(spellings[id]).sort(), deck.map((card) => card.id).sort(), id);
    for (const name of Object.values(spellings[id]).flat()) assert.match(name, new RegExp(`^[\\p{Script=${script}}\\u0964\\u200c\\u200d ]+$`, "u"), `${id}: ${name}`);
  }
});
const admitLines = (card: Card, lines: string[]) => admit(lines, card).admitted;
const inLanguage = (id: string, card: Card): Card => ({ ...card, variants: [...card.variants, ...spellings[id][card.id]] });
test("a line with the idea's name in those letters is struck, also with an ending", () => {
  for (const { id } of LANGUAGES.filter(({ id }) => id !== "ta")) {
    for (const card of deck) {
      for (const name of spellings[id][card.id]) assert.deepEqual(admitLines(inLanguage(id, card), [`${name}?`]), [], `${id}: ${name}`);
    }
  }
  const stack = deck.find((card) => card.id === "stack")!;
  for (const [id, line] of [["hi", "यह स्टैकों में होता है"], ["kn", "ಇದು ಸ್ಟ್ಯಾಕ್ನಲ್ಲಿ ಇದೆ"], ["ml", "ഇത് സ്റ്റാക്കിൽ ആണ്"], ["bn", "এটা স্ট্যাকের মধ্যে"]]) assert.deepEqual(admitLines(inLanguage(id, stack), [line]), [], line);
});
test("ordinary words pass, also one that begins like a name", () => {
  const queue = inLanguage("hi", deck.find((card) => card.id === "queue")!);
  const line = "क्यूंकि जो पहले आया, वही पहले जाएगा";
  assert.deepEqual(admitLines(queue, [line]), [line]);
});

test("the months that come with the game are the ones a full list of languages has", () => {
  const own = LANGUAGES.filter(({ months }) => months);
  assert.deepEqual(own.map(({ id }) => id), ["pa", "or"]);
  for (const { id, months } of own) {
    const listed = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2026, month, 5)).toLocaleDateString(id, { month: "long", timeZone: "UTC" }));
    assert.deepEqual(months!.split(" "), listed);
  }
});
