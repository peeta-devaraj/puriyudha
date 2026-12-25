// Checks a WAV clip and rebuilds it with nothing in it but sound. Recorders add
// titles, dates and program names, and a title could name the concept.
import { CLIP_MAX_BYTES, CLIP_MAX_SECONDS, CLIP_MIN_SECONDS, CLIP_QUIET_PEAK, CLIP_SAMPLE_RATE } from "../settings.ts";

export type Clip = { audio: Buffer; seconds: number };

export class ClipRefused extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`The clip was refused: ${reason}`);
    this.name = "ClipRefused";
    this.reason = reason;
  }
}

const BYTES_PER_SECOND = CLIP_SAMPLE_RATE * 2; // 16-bit, one channel

function header(dataBytes: number): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "latin1");
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write("WAVEfmt ", 8, "latin1");
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // one channel
  h.writeUInt32LE(CLIP_SAMPLE_RATE, 24);
  h.writeUInt32LE(BYTES_PER_SECOND, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36, "latin1");
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

export function cleanClip(file: Buffer): Clip {
  if (file.length > CLIP_MAX_BYTES) throw new ClipRefused(`it is over ${CLIP_MAX_BYTES} bytes`);
  if (file.length < 12 || file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WAVE") {
    throw new ClipRefused("it is not a WAV file");
  }
  let isRightFormat = false;
  let sound: Buffer | null = null;
  for (let at = 12; at + 8 <= file.length; ) {
    const name = file.toString("latin1", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const start = at + 8;
    if (start + size > file.length) throw new ClipRefused("it is cut off");
    if (name === "fmt ") {
      if (size < 16) throw new ClipRefused("its format is unreadable");
      isRightFormat =
        file.readUInt16LE(start) === 1 &&
        file.readUInt16LE(start + 2) === 1 &&
        file.readUInt32LE(start + 4) === CLIP_SAMPLE_RATE &&
        file.readUInt16LE(start + 14) === 16;
    } else if (name === "data") {
      sound = file.subarray(start, start + size);
      break;
    }
    at = start + size + (size % 2);
  }
  if (!isRightFormat) throw new ClipRefused("it is not 16 kHz, 16-bit, one-channel PCM");
  if (sound === null || sound.length % 2 !== 0) throw new ClipRefused("it holds no usable sound");

  const seconds = sound.length / BYTES_PER_SECOND;
  if (seconds < CLIP_MIN_SECONDS) throw new ClipRefused(`it is under ${CLIP_MIN_SECONDS} second`);
  if (seconds > CLIP_MAX_SECONDS) throw new ClipRefused(`it is ${seconds.toFixed(1)} s, over ${CLIP_MAX_SECONDS}`);
  let peak = 0;
  for (let i = 0; i < sound.length; i += 2) peak = Math.max(peak, Math.abs(sound.readInt16LE(i)));
  if (peak < CLIP_QUIET_PEAK) throw new ClipRefused("it is almost silent");
  return { audio: Buffer.concat([header(sound.length), sound]), seconds };
}
