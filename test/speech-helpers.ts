// A pretend Saaras and Prism for the speech test. Sounds are made-up tones.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main, speechPaths } from "../scripts/speech.ts";
import type { SpeechDependencies } from "../scripts/speech.ts";
import { HEAR_ENDPOINT } from "../src/settings.ts";
import { clipSlots } from "../src/speech/plan.ts";
import type { ClipSlot } from "../src/speech/plan.ts";
import { deck, fakeClock, KEY, ok, reply, respond, tempFolder } from "./helpers.ts";

const chunk = (name: string, data: Buffer) => {
  const head = Buffer.alloc(8);
  head.write(name, 0, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
};

export type WavOptions = { seconds?: number; rate?: number; channels?: number; bits?: number; format?: number; peak?: number; title?: string; tag?: number };
export function wav(options: WavOptions = {}): Buffer {
  const { seconds = 2, rate = 16_000, channels = 1, bits = 16, format = 1, peak = 8_000, title, tag = 0 } = options;
  const samples = Buffer.alloc(Math.round(seconds * rate) * 2);
  for (let i = 0; i < samples.length; i += 2) samples.writeInt16LE(i % 80 < 40 ? peak : -peak, i);
  if (samples.length >= 4) samples.writeInt16LE(tag, 2); // makes every clip different
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(format, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE((rate * channels * bits) / 8, 8);
  fmt.writeUInt16LE((channels * bits) / 8, 12);
  fmt.writeUInt16LE(bits, 14);
  const parts = [Buffer.from("WAVE"), chunk("fmt ", fmt), ...(title ? [chunk("LIST", Buffer.from(`INFOINAM${title}`))] : []), chunk("data", samples), ...(title ? [chunk("id3 ", Buffer.from(title))] : [])];
  return chunk("RIFF", Buffer.concat(parts));
}

export type HearCall = { kind: "hear"; url: string; fields: [string, string][]; fileName: string; bytes: Buffer; headers: Record<string, string>; slot: ClipSlot; mode: string };
export type DecideCall = { kind: "decide"; url: string; body: string; lines: string[]; headers: Record<string, string> };
export type SpeechCall = HearCall | DecideCall;

// Words that name nothing, different for every clip and mode.
export const spoken = (slot: ClipSlot, mode: string) => `zqx ${mode} ${clipSlots().findIndex((s) => s.name === slot.name)} vvk`;
const slotOfLine = (line: string) => clipSlots()[Number(/^zqx \w+ (\d+)/.exec(line)?.[1] ?? -1)];

export type Hear = (call: HearCall, number: number) => Response | Promise<Response>;
export type Decide = (call: DecideCall, number: number) => Response | Promise<Response>;
export const hearWell: Hear = ({ slot, mode }) => respond(200, { request_id: "s-1", transcript: spoken(slot, mode), language_code: "ta-IN" });
export const decideWell: Decide = ({ lines }) => ok(reply(slotOfLine(lines[0])?.concept ?? "stack", 0.9));

export function speechProject() {
  const root = tempFolder();
  const paths = speechPaths(root);
  mkdirSync(join(root, "src", "decks"), { recursive: true });
  mkdirSync(paths.clips, { recursive: true });
  writeFileSync(paths.deck, JSON.stringify(deck));
  clipSlots().forEach((slot, i) => writeFileSync(join(paths.clips, `${slot.name}.wav`), wav({ title: `Title ${slot.concept}`, tag: i + 1 })));
  const env: Record<string, string | undefined> = {
    SARVAM_API_KEY: KEY,
    APPROVED_SPEECH_BUDGET_INR: "5",
    SPEECH_WORDS: "ai-assisted-development",
    SPEECH_DATA_SETTINGS_CHECKED: "2026-12-25",
  };
  const receipts = () => (existsSync(paths.receipts) ? readdirSync(paths.receipts).filter((f) => f.startsWith("speech-") && f.endsWith(".json")).sort((a, b) => a.slice(-22).localeCompare(b.slice(-22))).map((f) => join(paths.receipts, f)) : []);
  return { root, paths, env, output: [] as string[], receipts };
}
export type SpeechProject = ReturnType<typeof speechProject>;

let wall = Date.parse("2026-12-25T06:00:00Z");
export async function startSpeech(project: SpeechProject, argv: string[], hear: Hear = hearWell, decide: Decide = decideWell, extra: Partial<SpeechDependencies> = {}) {
  const calls: SpeechCall[] = [];
  const time = fakeClock();
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    if (url === HEAR_ENDPOINT) {
      const entries = [...(init.body as FormData).entries()];
      const file = entries.find(([name]) => name === "file")![1] as File;
      const bytes = Buffer.from(await file.arrayBuffer());
      const fields = entries.filter(([, value]) => typeof value === "string") as [string, string][];
      const call: HearCall = { kind: "hear", url, fields, fileName: file.name, bytes, headers, slot: clipSlots()[bytes.readInt16LE(46) - 1], mode: fields.find(([name]) => name === "mode")![1] };
      calls.push(call);
      time.advance(300);
      return hear(call, calls.length);
    }
    const body = String(init.body);
    const call: DecideCall = { kind: "decide", url, body, lines: JSON.parse(body).state.heard_so_far, headers };
    calls.push(call);
    time.advance(100);
    return decide(call, calls.length);
  }) as unknown as typeof fetch;
  const exitCode = await main(argv, {
    root: project.root,
    env: project.env,
    fetchImpl,
    source: "fake",
    print: (line) => void project.output.push(line),
    convert: () => {
      throw new Error("not in this test");
    },
    sleep: time.sleep,
    clock: time.clock,
    random: () => 0.5,
    now: () => (wall += 1),
    ...extra,
  });
  return { exitCode, calls, time, hears: calls.filter((c) => c.kind === "hear"), decides: calls.filter((c) => c.kind === "decide") };
}

export const HEAR = ["--live", "--stage", "hear"];
export const CORRECTED = ["--live", "--stage", "corrected"];
