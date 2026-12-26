// The whole web side as one function: a Request goes in, a Response comes out. It
// serves a fixed list of files, and answers.ts takes the questions.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { toCandidates } from "../sarvam/prism.ts";
import { herVoice } from "../speech/her-voice.ts";
import { createAnswers, headersFor } from "./answers.ts";
import type { AnswerOptions } from "./answers.ts";
import { loadReplay } from "./replay.ts";
import { translations } from "../words/store.ts";

export const CLIENT_FILES = [
  "src/client/app.ts",
  "src/client/compare.ts",
  "src/client/aloud.ts",
  "src/client/dom.ts",
  "src/client/language.ts",
  "src/client/microphone.ts",
  "src/client/reflect.ts",
  "src/client/shelf.ts",
  "src/client/stage.ts",
  "src/client/view.ts",
  "src/core/belief.ts",
  "src/core/debrief.ts",
  "src/core/doll.ts",
  "src/core/gaze.ts",
  "src/core/guard.ts",
  "src/core/instructions.ts",
  "src/core/languages.ts",
  "src/core/lines.ts",
  "src/core/round.ts",
  "src/core/selfcheck.ts",
  "src/core/sound.ts",
  "src/core/voice.ts",
  "src/core/words.ts",
  "src/learn/comparisons.ts",
  "src/learn/tutorial.ts",
  "src/learn/worked.ts",
  "src/settings.ts",
];

export type HandlerOptions = AnswerOptions & { root: string };

export function createHandler(options: HandlerOptions): (request: Request, player?: string) => Promise<Response> {
  const { root, deck, origin, source, microphone = false } = options;
  const { send, json, refuse, isOpen, answer } = createAnswers(options);

  const file = (path: string) => readFileSync(join(root, ...path.split("/")), "utf8");
  const clips = herVoice(root, deck);
  const languages = translations(root, deck, CLIENT_FILES);
  const sound = (bytes: Buffer) => new Response(new Uint8Array(bytes), { headers: { ...headersFor(microphone), "content-type": "audio/mpeg" } });
  const pages = new Map<string, () => Response | Promise<Response>>([
    ["/", () => send(200, "text/html", file("public/index.html"))],
    ["/icon.svg", () => send(200, "image/svg+xml", file("public/icon.svg"))],
    ["/style.css", () => send(200, "text/css", file("public/style.css"))],
    ["/game.json", async () => json(200, { source, microphone, open: await isOpen(), deck, voice: [...clips.keys()], languages: [...languages.keys()], replay: loadReplay(root, toCandidates(deck)) })],
    ...[...clips].map(([clip, bytes]): [string, () => Response] => [`/voice/${clip}.mp3`, () => sound(bytes)]),
    ...[...languages].map(([id, translation]): [string, () => Response] => [`/words/${id}.json`, () => json(200, translation)]),
    ...CLIENT_FILES.map((path): [string, () => Response] => [`/${path}`, () => send(200, "text/javascript", stripTypeScriptTypes(file(path)))]),
  ]);

  return async (request, player = "local") => {
    const url = new URL(request.url);
    if (url.origin !== origin) return refuse(421);
    const answered = answer(url.pathname, request, player);
    if (answered !== null) return answered;
    const page = pages.get(url.pathname);
    if (page === undefined) return json(404, { error: "not_found" });
    return request.method === "GET" ? page() : refuse(405);
  };
}
