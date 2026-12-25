// Turns samples from the browser into the one format the server takes: 16 kHz, 16-bit,
// one channel, with nothing in the file but sound.
import { CLIP_MAX_SECONDS, CLIP_MIN_SECONDS, CLIP_QUIET_PEAK, CLIP_SAMPLE_RATE } from "../settings.ts";

export function mixDown(channels: readonly Float32Array[]): Float32Array {
  const mono = new Float32Array(channels[0]?.length ?? 0);
  for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length;
  return mono;
}

// The recorder stops at the limit by a timer, so only its last few moments can be cut.
export function toWav(samples: Float32Array): Uint8Array {
  const count = Math.min(samples.length, CLIP_MAX_SECONDS * CLIP_SAMPLE_RATE);
  const view = new DataView(new ArrayBuffer(44 + count * 2));
  const name = (at: number, text: string) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  name(0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  name(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, CLIP_SAMPLE_RATE, true);
  view.setUint32(28, CLIP_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  name(36, "data");
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32_767), true);
  return new Uint8Array(view.buffer);
}

// Checked before anything is sent, so a useless clip costs nothing.
export function soundProblem(samples: Float32Array): "too_short" | "too_quiet" | null {
  if (samples.length < CLIP_MIN_SECONDS * CLIP_SAMPLE_RATE) return "too_short";
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak * 32_767 < CLIP_QUIET_PEAK + 1 ? "too_quiet" : null;
}
