// Speaking one line, as plain data. What was heard is only ever text for the speaker to
// check. Nothing here can pass it on: that takes a confirmed transcript, see round.ts.
import type { FailureKind } from "./round.ts";

export type VoiceProblem = "refused" | "no_microphone" | "too_short" | "too_quiet" | "nothing_heard" | FailureKind;
export type Voice = {
  phase: "off" | "asking" | "recording" | "reading" | "checking";
  ticket: number; // an answer counts only if it belongs to the current attempt
  text: string; // what was heard, once there is something to check
  problem: VoiceProblem | null;
};

export const SILENT: Voice = { phase: "off", ticket: 0, text: "", problem: null };

export const askToSpeak = (voice: Voice): Voice => (voice.phase === "off" ? { phase: "asking", ticket: voice.ticket + 1, text: "", problem: null } : voice);

const step = (voice: Voice, ticket: number, from: Voice["phase"], next: Partial<Voice>): Voice =>
  voice.phase === from && voice.ticket === ticket ? { ...voice, ...next } : voice;

export const microphoneIsOn = (voice: Voice, ticket: number): Voice => step(voice, ticket, "asking", { phase: "recording" });
export const recordingEnded = (voice: Voice, ticket: number): Voice => step(voice, ticket, "recording", { phase: "reading" });
export const wordsArrived = (voice: Voice, ticket: number, text: string): Voice =>
  step(voice, ticket, "reading", text === "" ? { phase: "off", problem: "nothing_heard" } : { phase: "checking", text });

// Anything that goes wrong ends this attempt. A transcript being checked is never lost to it.
export const voiceFailed = (voice: Voice, ticket: number, problem: VoiceProblem): Voice =>
  voice.ticket !== ticket || voice.phase === "off" || voice.phase === "checking" ? voice : { ...voice, phase: "off", problem };

// Cancelling, throwing the words away and having told her all end here. The new ticket
// makes sure that nothing still on its way can come back.
export const stopSpeaking = (voice: Voice): Voice => ({ phase: "off", ticket: voice.ticket + 1, text: "", problem: null });
