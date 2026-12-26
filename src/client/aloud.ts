// Her voice. Each line she has was spoken once by Sarvam's Bulbul, and the recordings come
// with the page, so playing one asks nobody anything. Without them she is silent, and the
// words are always in her bubble. Like the rest of the stage, this is never told the card.
import { $, say } from "./dom.ts";

let known = new Set<string>();
let isOn = true;
let output: AudioContext | null = null; // made at the first press, which is when a browser allows sound
let playing: AudioBufferSourceNode | null = null;
let turn = 0; // a recording that arrives after she has moved on is not played
const sounds = new Map<string, Promise<AudioBuffer>>();

export function hush(): void {
  turn++;
  playing?.stop();
  playing = null;
}

function load(clip: string, context: AudioContext): Promise<AudioBuffer> {
  const loading = sounds.get(clip) ?? fetch(`/voice/${clip}.mp3`).then(async (response) => {
    if (!response.ok) throw new Error("no recording");
    return context.decodeAudioData(await response.arrayBuffer());
  });
  sounds.set(clip, loading);
  loading.catch(() => sounds.delete(clip)); // so that the next time asks again
  return loading;
}

export async function sayAloud(clip: string): Promise<void> {
  hush();
  if (!isOn || !known.has(clip)) return;
  const mine = turn;
  try {
    output ??= new AudioContext();
    void output.resume();
    const sound = await load(clip, output);
    if (mine !== turn) return;
    playing = output.createBufferSource();
    playing.buffer = sound;
    playing.connect(output.destination);
    playing.start();
  } catch {
    // No sound here. Her words are on the screen.
  }
}

export function wireVoice(clips: readonly string[]): void {
  known = new Set(clips);
  $("aloud").hidden = $("aloud-note").hidden = known.size === 0;
  const label = () => say("aloud-button", isOn ? "Turn her voice off" : "Turn her voice on");
  $("aloud-button").addEventListener("click", () => {
    isOn = !isOn;
    if (!isOn) hush();
    label();
  });
  label();
}
