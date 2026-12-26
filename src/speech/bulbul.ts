// Everything about talking to Bulbul. A request holds one of her own lines, the voice and
// the sound format. Nothing a player typed can get here: see her-voice.ts for the lines.
import { SPEAK_ENDPOINT, SPEAK_MAX_REPLY_BYTES, SPEAK_MODEL, SPEAK_SAMPLE_RATE } from "../settings.ts";
import { isRetryable, isSeatBudgetExhausted, parseJson, ProviderError, realSleep, retryDelay, safeRequestId, sendOnce } from "../sarvam/transport.ts";
import type { CallOptions, ProviderErrorDetails, ProviderErrorKind } from "../sarvam/transport.ts";

export class BulbulError extends ProviderError {
  constructor(kind: ProviderErrorKind, details: ProviderErrorDetails = {}) {
    super("Bulbul", kind, details);
    this.name = "BulbulError";
  }
}

export const buildSpeakRequest = (text: string, voice: string): string =>
  JSON.stringify({ text, language_code: "en-IN", model: SPEAK_MODEL, speaker: voice, speech_sample_rate: SPEAK_SAMPLE_RATE, output_audio_codec: "mp3" });

const SMALLEST_SOUND = 2_000; // bytes. Less than that is not a spoken line
const isMp3 = (sound: Buffer) => sound.subarray(0, 3).toString("latin1") === "ID3" || (sound[0] === 0xff && (sound[1] & 0xe0) === 0xe0);

export function parseSpeakResponse(json: unknown): Buffer {
  const audios = (json as { audios?: unknown } | null | undefined)?.audios;
  const fail = (reason: string) => new BulbulError("invalid_response", { status: 200, reason });
  if (!Array.isArray(audios) || audios.length !== 1 || typeof audios[0] !== "string") throw fail("there is not exactly one recording");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audios[0])) throw fail("the recording is not base64");
  const sound = Buffer.from(audios[0], "base64");
  if (sound.length < SMALLEST_SOUND || !isMp3(sound)) throw fail("the recording is not an MP3");
  return sound;
}

export async function callBulbul(body: string, options: CallOptions): Promise<Buffer> {
  const { sleep = realSleep, random = Math.random } = options;
  for (let attempt = 1; ; attempt++) {
    await options.beforeAttempt(attempt);
    const outgoing = { url: SPEAK_ENDPOINT, headers: { "content-type": "application/json" }, body, maxReplyBytes: SPEAK_MAX_REPLY_BYTES };
    const reply = await sendOnce(outgoing, options, (kind) => new BulbulError(kind));
    const json = parseJson(reply.text);
    if (reply.status === 200) return parseSpeakResponse(json);
    if (!isRetryable(attempt, reply)) {
      throw new BulbulError("http", { status: reply.status, requestId: safeRequestId(reply, json, body, options.key), seatBudgetExhausted: isSeatBudgetExhausted(reply) });
    }
    await sleep(retryDelay(reply.retryAfter, random));
  }
}
