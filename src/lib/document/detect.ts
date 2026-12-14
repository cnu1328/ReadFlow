/**
 * Decides whether pasted text is Markdown. Plain prose scores 0; a couple of
 * clear Markdown constructs (a heading, a fence, a table, links, bold...)
 * push the score past the threshold.
 */
const STRONG_LINE_SIGNALS: Array<[RegExp, number]> = [
  [/^#{1,6}\s+\S/, 3], // # Heading
  [/^\s*(```|~~~)/, 3], // code fence
  [/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/, 3], // table separator row
  [/^\s*>\s+\S/, 1], // > quote
  [/^\s*[-*+]\s+\[[ xX]\]\s/, 2], // - [ ] task
  [/^\s*[-*+]\s+\S/, 1], // - bullet
  [/^\s*\d{1,3}[.)]\s+\S/, 1], // 1. item
  [/^\s*([-*_])(\s*\1){2,}\s*$/, 1], // --- rule
];

const INLINE_SIGNALS: Array<[RegExp, number]> = [
  [/!\[[^\]]*\]\([^)\s]+\)/g, 2], // ![alt](src)
  [/\[[^\]\n]+\]\([^)\s]+\)/g, 2], // [text](url)
  [/\*\*[^*\n]+\*\*|__[^_\n]+__/g, 2], // **bold**
  [/`[^`\n]+`/g, 1], // `code`
  [/(^|\s)\*[^*\s][^*\n]*\*(?=\s|$|[.,;:!?])/g, 1], // *emphasis*
];

const THRESHOLD = 3;
const MAX_LINES = 600;

export function markdownScore(text: string): number {
  let score = 0;
  const lines = text.split(/\r?\n/, MAX_LINES);
  for (const line of lines) {
    for (const [pattern, weight] of STRONG_LINE_SIGNALS) {
      if (pattern.test(line)) {
        score += weight;
        break;
      }
    }
    if (score >= THRESHOLD * 4) return score;
  }
  const sample = text.slice(0, 40_000);
  for (const [pattern, weight] of INLINE_SIGNALS) {
    const matches = sample.match(pattern);
    if (matches) score += Math.min(matches.length, 3) * weight;
  }
  return score;
}

export function looksLikeMarkdown(text: string): boolean {
  return markdownScore(text) >= THRESHOLD;
}
