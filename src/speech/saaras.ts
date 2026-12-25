// Everything about talking to Saaras. A request holds the sound, the model, the mode
// and the language spoken. There is no parameter for a concept, a word list or a hint.
import { HEAR_ENDPOINT, HEAR_MODEL, TRANSCRIPT_MAX_CHARACTERS } from "../settings.ts";
import { tidyLine } from "../core/lines.ts";
import type { Language } from "../core/types.ts";
import { isRetryable, isSeatBudgetExhausted, parseJson, ProviderError, realSleep, retryDelay, safeRequestId, sendOnce } from "../sarvam/transport.ts";
import type { CallOptions, ProviderErrorDetails, ProviderErrorKind } from "../sarvam/transport.ts";

export type HearMode = "codemix" | "translate" | "transcribe";
const LANGUAGE_CODES: Record<Language, string> = { en: "en-IN", "ta-en": "ta-IN" };

export class SaarasError extends ProviderError {
  constructor(kind: ProviderErrorKind, details: ProviderErrorDetails = {}) {
    super("Saaras", kind, details);
    this.name = "SaarasError";
  }
}

// Every clip goes out under the same file name.
export function buildHearForm(audio: Buffer, mode: HearMode, language: Language): FormData {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/wav" }), "clip.wav");
  form.append("model", HEAR_MODEL);
  form.append("mode", mode);
  form.append("language_code", LANGUAGE_CODES[language]);
  return form;
}

// An empty transcript is a real answer: she caught no words.
export function parseHearResponse(json: unknown): string {
  const transcript = (json as { transcript?: unknown } | null | undefined)?.transcript;
  if (typeof transcript !== "string") throw new SaarasError("invalid_response", { status: 200, reason: "there is no transcript" });
  const text = tidyLine(transcript);
  if ([...text].length > TRANSCRIPT_MAX_CHARACTERS) {
    throw new SaarasError("invalid_response", { status: 200, reason: `the transcript is over ${TRANSCRIPT_MAX_CHARACTERS} characters` });
  }
  return text;
}

export type HearResult = { transcript: string; attempts: number; latencyMs: number };

export async function callSaaras(form: FormData, options: CallOptions): Promise<HearResult> {
  const { sleep = realSleep, random = Math.random, clock = () => performance.now() } = options;
  let firstSentAt: number | null = null;
  for (let attempt = 1; ; attempt++) {
    await options.beforeAttempt(attempt);
    firstSentAt ??= clock();
    const reply = await sendOnce({ url: HEAR_ENDPOINT, headers: {}, body: form }, options, (kind) => new SaarasError(kind));
    const json = parseJson(reply.text);
    if (reply.status === 200) {
      return { transcript: parseHearResponse(json), attempts: attempt, latencyMs: clock() - firstSentAt };
    }
    if (!isRetryable(attempt, reply)) {
      const requestId = safeRequestId(reply, json, "", options.key);
      throw new SaarasError("http", { status: reply.status, requestId, seatBudgetExhausted: isSeatBudgetExhausted(reply) });
    }
    await sleep(retryDelay(reply.retryAfter, random));
  }
}
