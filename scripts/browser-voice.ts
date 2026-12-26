// The voice part of the Chrome check. Her recordings are made by the real script, with
// Bulbul pretended, in a throwaway copy of the game. They are silent MP3s, each of its own
// length, so the page has to load and play a real file and the check can tell which one.
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { everyClip } from "../src/core/doll.ts";
import type { Card } from "../src/core/types.ts";
import { SPEAK_VOICES } from "../src/settings.ts";
import type { startBrowser } from "./browser.ts";
import { wait } from "./browser.ts";
import { main } from "./her-voice.ts";

const FRAME = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0xc4]), Buffer.alloc(413)]); // 26 ms of silence
const silentMp3 = (frames: number) => Buffer.concat(Array.from({ length: frames }, () => FRAME));
const SHORTEST = 120; // frames, about three seconds, so that she can be interrupted

export async function copyWithVoice(root: string, deck: readonly Card[]): Promise<string> {
  const copy = mkdtempSync(join(tmpdir(), "puriyudha-voice-"));
  for (const folder of ["public", "src", "fixtures"]) cpSync(join(root, folder), join(copy, folder), { recursive: true });
  rmSync(join(copy, "public", "voice"), { recursive: true, force: true }); // the real ones, if there are any
  const { receipt } = JSON.parse(readFileSync(join(root, "fixtures", "recorded-round.json"), "utf8"));
  cpSync(join(root, "receipts", receipt), join(copy, "receipts", receipt));
  const texts = everyClip(deck).map(({ text }) => text);
  const fetchImpl = (async (_: string, init: RequestInit) => {
    const sound = silentMp3(SHORTEST + texts.indexOf(JSON.parse(String(init.body)).text));
    return new Response(JSON.stringify({ request_id: "pretend", audios: [sound.toString("base64")] }));
  }) as unknown as typeof fetch;
  const env = { SARVAM_API_KEY: "made-up-key-for-the-check", HER_VOICE_BUDGET_INR: "10" };
  const code = await main(["--live", "--voice", SPEAK_VOICES[0]], { root: copy, env, fetchImpl, source: "fake", print: () => {}, sleep: async () => {} });
  if (code !== 0) throw new Error("The pretend recordings were not made");
  return copy;
}

type Tools = Awaited<ReturnType<typeof startBrowser>> & { deck: readonly Card[]; open: () => Promise<void> };
export async function aloud({ cdp, look, until, click, text, tell, size, shoot, check, requests, open, deck, allowMicrophone }: Tools, origin: string): Promise<void> {
  await cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.__heard = []; window.__outputs = new Set();
      const decode = BaseAudioContext.prototype.decodeAudioData, start = AudioBufferSourceNode.prototype.start;
      BaseAudioContext.prototype.decodeAudioData = async function (bytes) { const size = bytes.byteLength; const sound = await decode.call(this, bytes); sound.size = size; return sound; };
      AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer?.size) { window.__outputs.add(this.context); window.__heard.push("start " + this.buffer.size); const from = this.context.currentTime; this.addEventListener("ended", () => window.__heard.push(this.context.currentTime - from < this.buffer.duration - 0.3 ? "cut off" : "finished")); } return start.apply(this, a); };
`,
  });
  const clips = everyClip(deck).map(({ clip }) => clip);
  const heard = async (): Promise<string[]> =>
    (await look("window.__heard")).map((event: string) => (!event.startsWith("start") ? event : clips[Number(event.split(" ")[1]) / FRAME.length - SHORTEST] ?? event));
  const says = (clip: string) => until(`window.__heard.includes("start ${(SHORTEST + clips.indexOf(clip)) * FRAME.length}")`, `she says ${clip}`);
  // She was stopped in the middle of a line, by the clock of the sound itself. A busy computer may take a moment to say so.
  const cutOff = async () => {
    for (let i = 0; i < 60 && (await heard()).at(-1) !== "cut off"; i++) await wait(50);
    return (await heard()).at(-1) === "cut off";
  };
  const lines = async () => (await heard()).filter((event) => event !== "cut off" && event !== "finished");
  const asked = () => requests.filter((r) => r.url.includes("/voice/")).map((r) => r.url.split("/voice/")[1]);

  await size(1366, 768);
  await open();
  check("voice: the first screen says that it is an AI voice, and has a button to turn it off", (await text("aloud-note")).includes("AI voice") && (await text("aloud-button")) === "Turn her voice off", await text("aloud-button"));
  check("voice: nothing is loaded or played before the player presses anything", asked().length === 0 && (await heard()).length === 0, asked());
  await click("watch");
  await says("listening");
  await click("next");
  await says("guess.recursion");
  await shoot("voice-1-wrong-guess");
  await click("real");
  await says("revised.dynamic_programming");
  const said = await lines();
  check("voice: she says what her bubble says, in order, and once each", said.join() === "listening,guess.recursion,revised.dynamic_programming" && (await text("bubble")) === "No, wait. Is it Dynamic programming?", said);
  await click("aloud-button");
  check("voice: turning it off stops her in the middle of a line", (await cutOff()) && (await text("aloud-button")) === "Turn her voice on", await heard());
  await click("next");
  await until('document.getElementById("bubble").textContent.startsWith("I still think")', "the last line's answer");
  await wait(700);
  check("voice: while it is off she only writes", (await lines()).length === 3 && !asked().includes("still.dynamic_programming.mp3"), asked());
  await click("aloud-button");

  await click("reset");
  await look(`window.__pick = ${deck.findIndex(({ id }) => id === "stack")}`);
  await click("take-card");
  await click("explain");
  await tell("It is a useful idea.", "uncertain");
  await says("not_enough");
  check("voice: she speaks in a round of the player's own too", (await heard()).at(-1) === "not_enough", await heard());
  await allowMicrophone(origin, "granted");
  await click("speak");
  check("voice: she stops when the player starts to speak, so the microphone doesn't hear her", await cutOff(), await heard());
  await click("cancel");
  await tell("The last one in is the first one out.", "uncertain");
  await says("maybe.stack");
  await click("reset");
  check("voice: leaving the round stops her", await cutOff(), await heard());
  await look('[...window.__outputs].at(-1).dispatchEvent(new Event("error"))');
  await click("watch");
  await until("window.__outputs.size === 2", "a new sound output");
  check("voice: when the sound device fails, she speaks again from the next line", (await heard()).at(-1) === "listening", await heard());
  check("voice: nothing asked for a recording that isn't there", asked().every((name) => clips.includes(name.replace(/\.mp3$/, ""))), asked());

  await size(375, 812, true);
  await open();
  check("voice, phone: the button is large enough and nothing sticks out", (await look('document.getElementById("aloud-button").getBoundingClientRect().height')) >= 44 && (await look("document.documentElement.scrollWidth <= innerWidth")));
  await shoot("voice-2-phone");
  for (const [width, height] of [[375, 812], [1280, 800], [1366, 768], [1600, 900]]) {
    await size(width, height, width < 500);
    await open();
    await click("watch");
    const [bar, button, words] = await look(`(() => { const box = (e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; }; const range = document.createRange(); range.selectNodeContents(document.getElementById("banner")); return [box(document.getElementById("banner")), box(document.getElementById("aloud-button")), box(range)]; })()`);
    const next = await look(`[...document.body.children].filter((e) => e.checkVisibility() && !["banner", "aloud"].includes(e.id))[0].getBoundingClientRect().top`);
    check(`voice, ${width} wide: the button is in the corner of the bar, beside its words, and takes no room from the game`, button.top === 0 && button.right <= width && words.right + 8 <= button.left && Math.abs(next - bar.bottom) < 0.1, JSON.stringify({ bar, button, words, next }));
  }
}
