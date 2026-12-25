// The one way any text becomes a line she can hear, whether it was typed or is a
// transcript the speaker has confirmed.
import { MAX_LINE_CHARACTERS } from "../settings.ts";

const length = (text: string) => [...text].length;

// Same characters, one form: no control characters, single spaces, nothing at the ends.
export const tidyLine = (text: string): string =>
  text.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim();

export const isTooLong = (line: string): boolean => length(line) > MAX_LINE_CHARACTERS;

// A long transcript becomes several lines, cut at the last space that fits.
export function splitLine(text: string): string[] {
  const lines: string[] = [];
  let rest = tidyLine(text);
  while (isTooLong(rest)) {
    const start = [...rest].slice(0, MAX_LINE_CHARACTERS + 1).join("");
    const space = start.lastIndexOf(" ");
    const cut = space > 0 ? space : [...rest].slice(0, MAX_LINE_CHARACTERS).join("").length;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest !== "") lines.push(rest);
  return lines;
}
