// The online part of the Chrome check: the very files the host will serve, with the real
// Worker and the real counter behind them, and Sarvam pretended. Nothing leaves this computer.
import type { Card } from "../src/core/types.ts";
import { listen } from "../src/web/listen.ts";
import { onlineFiles } from "./build-online.ts";
import type { startBrowser } from "./browser.ts";
import { wait } from "./browser.ts";
import { pretendHost } from "./pretend-host.ts";

const SETTINGS = {
  SARVAM_API_KEY: "made-up-key-for-the-check", ONLINE_OPENING: "check", APPROVED_ONLINE_ATTEMPTS: "3", APPROVED_ONLINE_ATTEMPTS_PER_DAY: "3",
  APPROVED_ONLINE_BUDGET_INR: "1", ONLINE_DATA_SETTINGS_CHECKED: "2026-12-25",
};
const TYPES: Record<string, string> = { html: "text/html", svg: "image/svg+xml", css: "text/css", json: "application/json", js: "text/javascript" };

type Mood = "well" | "dead" | "slow";
export async function serveOnline(root: string, deck: readonly Card[], sarvam: typeof fetch) {
  const files = onlineFiles(root);
  const headers = files.get("_headers")!.split("\n").slice(1).filter(Boolean).map((line) => line.trim().split(/: (.*)/s).slice(0, 2) as [string, string]);
  const state = { mood: "well" as Mood, world: null as unknown as ReturnType<typeof pretendHost> };
  const web = await listen((origin) => {
    state.world = pretendHost(origin, deck, SETTINGS, (body) => sarvam("prism", { body }));
    return async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/")) {
        if (state.mood === "dead") return new Response("<h1>Error 1101</h1>", { status: 500, headers: { "content-type": "text/html" } });
        if (state.mood === "slow") await wait(20_000);
        return state.world.call(request);
      }
      const name = pathname === "/" ? "index.html" : pathname.slice(1);
      const file = name === "_headers" ? undefined : files.get(name);
      if (file === undefined) return state.world.call(request); // like the host, for whatever isn't a file
      return new Response(file, { headers: [...headers, ["content-type", `${TYPES[name.split(".").pop()!]}; charset=utf-8`]] });
    };
  }, 0);
  return Object.assign(state, { web });
}

type Tools = Awaited<ReturnType<typeof startBrowser>> & { open: () => Promise<void>; heard: readonly string[]; host: Awaited<ReturnType<typeof serveOnline>> };
export async function online({ look, until, press, text, focused, click, tell, shoot, size, check, requests, troubles, open, heard, host }: Tools): Promise<void> {
  const view = () => look("document.body.dataset.view");
  const seen = (id: string) => look(`document.getElementById("${id}").checkVisibility()`);
  const asked = () => requests.filter((r) => r.url.endsWith("/api/believe")).length;
  const toConsent = async () => {
    await click("tile-stack");
    await click("explain");
  };

  await size(390, 844, true);
  await open();
  check("online: the page starts from the host's files, and offers a card", (await seen("take-card")) && !(await seen("shut")) && (await text("banner")).startsWith("LIVE."), await text("banner"));
  await toConsent();
  const words = await text("consent");
  check("online: before the first line it says where lines go and who may keep them", (await view()) === "consent" && words.includes("goes to Sarvam, an AI company") && words.includes("Sarvam may keep a copy") && words.includes("runs on Cloudflare, which sees your internet address"), words);
  check("online: nothing can be typed yet, nothing is ticked, and the question has the focus", !(await seen("line")) && (await look('document.querySelectorAll("#consent input").length')) === 0 && (await focused()) === "consent-title", await focused());
  await shoot("phone-consent", true);
  for (const width of [320, 390, 768, 1280]) {
    await size(width, 800, width < 768);
    const wide = await look("document.scrollingElement.scrollWidth - innerWidth");
    check(`online: the question fits ${width} px`, wide <= 0, wide);
  }
  await shoot("desktop-consent", true);
  await click("decline");
  check("online: saying no starts the recorded round, and nothing was sent", (await view()) === "round" && (await text("banner")).startsWith("RECORDED ROUND") && asked() === 0 && heard.length === 0, await text("banner"));
  await click("next");
  await until('document.getElementById("state").dataset.state === "wrong"', "the first recorded line");
  await click("reset");

  await toConsent();
  check("online: a no isn't remembered as a yes", (await view()) === "consent");
  await press("Tab");
  check("online: the next key press reaches the answer", (await focused()) === "agree", await focused());
  await press("Enter");
  check("online: after a yes the round starts at the line", (await view()) === "round" && (await focused()) === "line", await focused());
  await tell("The last one in is on top of the pile, and it is the most recent.", "likely");
  check("online: she answers through the counter", heard.length === 1 && host.world.state().attempts === 1 && Object.keys(host.world.state().waiting).length === 0, host.world.state());
  await click("reset");
  await toConsent();
  check("online: she asks once while the page is open", (await view()) === "round");
  await open();
  await toConsent();
  check("online: and again when it is opened anew, because nothing was saved", (await view()) === "consent");
  await click("agree");
  await tell("Words with no cue in them.", "uncertain");
  await tell("More words with no cue.", "uncertain");

  // The third attempt was the last one the owner approved
  const quiet = troubles.length;
  await tell("One line too many.", "failed");
  check("online: at the limit nothing more is sent, and the page says why", heard.length === 3 && (await text("state-text")).startsWith("The spending limit for this game is used up"), await text("state-text"));
  await shoot("mocked-online-limit-reached");

  const isShut = async (why: string) => {
    check(`online, ${why}: no round is offered, the page says so, and the recorded round plays`, !(await seen("take-card")) && (await text("shut")).startsWith("Live play is closed right now"), await text("shut"));
    await click("watch");
    await click("next");
    await until('document.getElementById("state").dataset.state === "wrong"', "the first recorded line");
  };
  await open();
  await isShut("the limit is reached");
  host.mood = "dead";
  await open();
  await isShut("the server is down");
  await shoot("mocked-online-server-down");
  host.mood = "slow";
  const from = Date.now();
  await open();
  const took = Date.now() - from;
  check("online, the server hangs: the page waits about four seconds and goes on", took > 3_500 && took < 6_000, took);
  await isShut("the server hangs");
  host.mood = "well";
  const logged = troubles.splice(quiet);
  check("online: only the refused line and the dead server were logged", logged.every((line) => line.includes("/api/believe") || line.includes("/api/open")), logged);
}
