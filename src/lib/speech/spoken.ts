/**
 * How a displayed token is said aloud. Most tokens are spoken as they are; a
 * few are cleaned so text-to-speech does not read out markup or noise.
 */

const PICTOGRAPHS = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const URL = /^([("'“‘[<]*)((?:https?:\/\/|www\.)\S*?)([)"'”’\]>.,;:!?]*)$/i;
const EDGE_MARKUP = /^[*_~`#>|•▪◦‣·]+|[*_~`|]+$/g;
const NOISE_ONLY = /^[•▪◦‣·*#>|~`_]+$/;

export function spokenForm(text: string): string {
  const withoutEmoji = text.replace(PICTOGRAPHS, "");
  if (!withoutEmoji) return "";
  const url = URL.exec(withoutEmoji);
  if (url) return `${url[1]}link${url[3]}`;
  if (NOISE_ONLY.test(withoutEmoji)) return "";
  const cleaned = withoutEmoji.replace(EDGE_MARKUP, "");
  return cleaned || "";
}

/**
 * Relative speaking time of a spoken token, in "units" (≈ characters). Used to
 * estimate which word is being spoken when the voice reports no word timing.
 */
export function tokenWeight(spoken: string): number {
  const letters = spoken.match(/\p{L}/gu)?.length ?? 0;
  // Numbers are read as words ("2024" is "twenty twenty-four"): a digit takes about three letters' time.
  const digits = spoken.match(/\p{N}/gu)?.length ?? 0;
  let weight = Math.max(letters + digits * 3, 1) + 1;
  if (/[.!?…]["'”’)\]]*$/.test(spoken)) weight += 5;
  else if (/[,;:]["'”’)\]]*$/.test(spoken)) weight += 3;
  else if (/[—–]$/.test(spoken)) weight += 2;
  return weight;
}
