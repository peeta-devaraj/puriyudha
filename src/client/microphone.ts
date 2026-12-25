// The browser's microphone. It is on only between start() and stop() or cancel(), and
// the sound stays in this page's memory until it is sent or dropped.
import { mixDown } from "../core/sound.ts";
import type { VoiceProblem } from "../core/voice.ts";
import { CLIP_SAMPLE_RATE } from "../settings.ts";

export type Recording = {
  level: () => number; // how loud it is right now, 0 to 1
  stop: () => Promise<Float32Array>; // one channel at 16 kHz
  cancel: () => void;
};

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia) && "MediaRecorder" in window;

export const problemOf = (error: unknown): VoiceProblem =>
  error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError") ? "refused" : "no_microphone";

export async function startRecording(isStillWanted: () => boolean): Promise<Recording | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  if (!isStillWanted()) {
    release(); // the permission came after the speaker had changed their mind
    return null;
  }
  const context = new AudioContext();
  const close = () => {
    release();
    void context.close().catch(() => {});
  };
  try {
    // Only for the loudness bar, which may start a second late. The recorder doesn't.
    const analyser = context.createAnalyser();
    analyser.fftSize = 8_192; // about 170 ms: longer than the gap between two looks at it, so no sound is missed
    context.createMediaStreamSource(stream).connect(analyser);
    const wave = new Float32Array(analyser.fftSize);
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    const ended = new Promise((done) => recorder.addEventListener("stop", done, { once: true }));
    recorder.start();
    return {
      level() {
        analyser.getFloatTimeDomainData(wave);
        return Math.min(1, wave.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
      },
      async stop() {
        if (recorder.state !== "inactive") recorder.stop();
        await ended;
        close();
        const bytes = await new Blob(parts).arrayBuffer();
        // Decoding in a 16 kHz context also resamples.
        const sound = await new OfflineAudioContext(1, 1, CLIP_SAMPLE_RATE).decodeAudioData(bytes);
        return mixDown(Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)));
      },
      cancel() {
        if (recorder.state !== "inactive") recorder.stop();
        parts.length = 0;
        close();
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
