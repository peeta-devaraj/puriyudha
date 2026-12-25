// Whose voices the clips hold. The computer-voice check runs the same code as the speech
// test, with its own folders, ledger, approval and limit, so neither can use up, unlock
// or stand in for the other.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { MICRO_INR, SPEECH_MAX_ATTEMPTS, SPEECH_MAX_BUDGET_INR, VOICE_CHECK_MAX_BUDGET_INR } from "../settings.ts";
import type { Language } from "../core/types.ts";
import type { SpeechLimits } from "./ledger.ts";
import { clipSlots } from "./plan.ts";
import { sha256 } from "./store.ts";

export type Voices = "human" | "computer";
export const VOICES = {
  human: { title: "Speech test", folder: "", budget: "APPROVED_SPEECH_BUDGET_INR", max_inr: SPEECH_MAX_BUDGET_INR, note: "Recordings of a person." },
  computer: {
    title: "Computer-voice check",
    folder: "computer-voices",
    budget: "APPROVED_VOICE_CHECK_BUDGET_INR",
    max_inr: VOICE_CHECK_MAX_BUDGET_INR,
    note: "Computer voices read these lines. Nobody spoke them, so this says nothing about how well people are understood, and it cannot pass the speech test.",
  },
} as const;

export const limitsFor = (voices: Voices): SpeechLimits => ({ attempts: SPEECH_MAX_ATTEMPTS, budgetMicroInr: VOICES[voices].max_inr * MICRO_INR });

export type VoiceScript = { voices: Record<Language, string>; lines: Record<string, string> };
export function readVoiceScript(path: string): VoiceScript {
  const script = JSON.parse(readFileSync(path, "utf8"));
  const wrong = clipSlots().filter(({ name, language }) => typeof script.lines?.[name] !== "string" || typeof script.voices?.[language] !== "string");
  if (script.provenance !== "ai-assisted-development" || wrong.length > 0) throw new Error("The lines for the computer voices are not usable");
  return script;
}

// What is read out and by which voice, whatever the file looks like around it.
export const scriptHash = ({ voices, lines }: VoiceScript): string =>
  sha256(JSON.stringify([voices["ta-en"], voices.en, clipSlots().map(({ name }) => [name, lines[name]])]));

// The script and the 16 sounds were written down and committed before anything was sent.
export type Frozen = { script_sha256: string; clip_sha256s: Record<string, string> };
export function frozenProblems(path: string, script_sha256: string, clip_sha256s: readonly string[]): string[] {
  let frozen: Frozen;
  try {
    frozen = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return ["fixtures/computer-voices.frozen.json cannot be read"];
  }
  const problems = frozen.script_sha256 === script_sha256 ? [] : ["The lines are not the frozen ones in fixtures/computer-voices.frozen.json"];
  const changed = clipSlots().filter(({ name }, i) => frozen.clip_sha256s?.[name] !== clip_sha256s[i]).map(({ name }) => name);
  return changed.length === 0 ? problems : [...problems, `These clips are not the frozen ones: ${changed.join(", ")}`];
}

export type SpeakJob = { voice: string; text: string; path: string };

// Windows' own voices, on this computer. Nothing is sent anywhere.
const SPEAK = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Runtime.WindowsRuntime",
  "$synthesizer = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media, ContentType=WindowsRuntime]",
  "$stream = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media, ContentType=WindowsRuntime]",
  "$wait = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0].MakeGenericMethod($stream)",
  "foreach ($job in (ConvertFrom-Json $env:SPEAK_JOBS)) {",
  "  $voice = $synthesizer::AllVoices | Where-Object { $_.DisplayName -eq $job.voice } | Select-Object -First 1",
  "  if ($null -eq $voice) { throw 'A voice is not installed' }",
  "  $speaker = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer",
  "  $speaker.Voice = $voice",
  "  $sound = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($wait.Invoke($null, @($speaker.SynthesizeTextToStreamAsync($job.text))).Result)",
  "  $file = [IO.File]::Create($job.path)",
  "  try { $sound.CopyTo($file) } finally { $file.Close() }",
  "}",
].join("\n");

export function speakOnWindows(jobs: readonly SpeakJob[]): void {
  const { SARVAM_API_KEY: _, ...env } = process.env; // the voices have no business with the key
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SPEAK], { env: { ...env, SPEAK_JOBS: JSON.stringify(jobs) }, stdio: "ignore", timeout: 90_000 });
}
