import type { ReadDoc, Segment } from "@/lib/document/types";
import { spokenForm, tokenWeight } from "./spoken";

/**
 * One utterance: a sentence (or a clause of a long sentence) of the document.
 * Speaking sentence by sentence keeps every utterance short, which avoids
 * Chrome cutting long utterances off, keeps timing estimates accurate and
 * makes seeking instant.
 */
export interface Chunk {
  /** Token range `[from, to)`. */
  from: number;
  to: number;
  /** Text handed to the speech engine. */
  text: string;
  /** Per token (index − from): start/end offset in `text`, or -1 when the token is not spoken. */
  starts: number[];
  ends: number[];
  /** Per token: cumulative speaking weight up to and including the token. */
  cumulative: number[];
  totalUnits: number;
  /** Number of spoken tokens that contain letters or digits. */
  words: number;
}

export interface PlanOptions {
  skipCode: boolean;
  maxChars: number;
}

const SENTENCE_END = /[.!?…]+["'”’)\]]*$/;
const CLAUSE_END = /[,;:—–]["'”’)\]]*$/;
const ABBREVIATIONS = new Set([
  "mr.", "mrs.", "ms.", "dr.", "prof.", "sr.", "jr.", "st.", "mt.", "vs.", "v.", "e.g.", "i.e.", "cf.",
  "fig.", "no.", "approx.", "dept.", "est.", "inc.", "ltd.", "co.", "corp.", "gen.", "gov.", "sgt.",
]);

export function endsSentence(text: string): boolean {
  if (!SENTENCE_END.test(text)) return false;
  const bare = text.toLowerCase().replace(/^[("'“‘[]+/, "");
  if (ABBREVIATIONS.has(bare)) return false;
  if (/^[A-Z]\.$/.test(text)) return false; // an initial, as in "J. R. R. Tolkien"
  return true;
}

function endsClause(text: string): boolean {
  return CLAUSE_END.test(text);
}

/**
 * Utterance length cap. Slower speech gets shorter chunks so each stays well
 * under ~12 seconds. Faster speech does not get longer ones: every utterance
 * boundary re-synchronizes an estimated highlight, so long utterances would let
 * it drift further.
 */
export function maxCharsForRate(rate: number): number {
  return Math.min(160, Math.max(80, Math.round(160 * rate)));
}

export function isSkipped(segment: Segment, options: Pick<PlanOptions, "skipCode">): boolean {
  return segment.code && options.skipCode;
}

/** The first token at or after `from` that belongs to a segment that is read aloud. */
export function firstReadableToken(doc: ReadDoc, from: number, options: Pick<PlanOptions, "skipCode">): number {
  let index = Math.max(0, from);
  while (index < doc.tokens.length) {
    const segment = doc.segments[doc.tokens[index].segment];
    if (!isSkipped(segment, options)) return index;
    index = segment.tokenEnd;
  }
  return doc.tokens.length;
}

function sameGroup(a: Segment, b: Segment): boolean {
  return a.group !== undefined && a.group === b.group;
}

/** Plans the utterance that starts at token `from` (or the next readable token). */
export function planChunk(doc: ReadDoc, from: number, options: PlanOptions): Chunk | null {
  const start = firstReadableToken(doc, from, options);
  if (start >= doc.tokens.length) return null;

  const { tokens, segments } = doc;
  let end = start;
  let chars = 0;
  let lastClauseEnd = -1;

  while (end < tokens.length) {
    const token = tokens[end];
    if (end > start) {
      const previous = tokens[end - 1];
      if (token.segment !== previous.segment) {
        const next = segments[token.segment];
        if (!sameGroup(segments[previous.segment], next) || isSkipped(next, options)) break;
      }
    }
    chars += token.text.length + 1;
    end++;
    if (endsSentence(token.text)) break;
    if (endsClause(token.text)) lastClauseEnd = end;
    if (chars >= options.maxChars && end < tokens.length && tokens[end].segment === token.segment) {
      if (lastClauseEnd > start + 2) end = lastClauseEnd;
      break;
    }
  }

  return buildChunk(doc, start, end);
}

export function buildChunk(doc: ReadDoc, from: number, to: number): Chunk {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const cumulative: number[] = [];
  let total = 0;
  let words = 0;

  for (let index = from; index < to; index++) {
    const token = doc.tokens[index];
    const spoken = spokenForm(token.text);
    if (!spoken) {
      starts.push(-1);
      ends.push(-1);
      cumulative.push(total);
      continue;
    }
    if (text) {
      const cellBoundary = index > from && doc.tokens[index - 1].segment !== token.segment;
      text += cellBoundary && !/[.,;:!?]$/.test(text) ? ", " : " ";
    }
    starts.push(text.length);
    text += spoken;
    ends.push(text.length);
    total += tokenWeight(spoken);
    cumulative.push(total);
    if (token.isWord) words++;
  }

  return { from, to, text, starts, ends, cumulative, totalUnits: total, words };
}

function lastSpoken(chunk: Chunk): number {
  for (let k = chunk.starts.length - 1; k >= 0; k--) if (chunk.starts[k] >= 0) return chunk.from + k;
  return chunk.from;
}

/** Maps a `boundary` event's `charIndex` to the token being spoken. */
export function tokenAtChar(chunk: Chunk, charIndex: number): number {
  for (let k = 0; k < chunk.ends.length; k++) {
    if (chunk.starts[k] >= 0 && chunk.ends[k] > charIndex) return chunk.from + k;
  }
  return lastSpoken(chunk);
}

/** Maps an estimated amount of speech (in weight units) to the token being spoken. */
export function tokenAtUnits(chunk: Chunk, units: number): number {
  for (let k = 0; k < chunk.cumulative.length; k++) {
    if (chunk.starts[k] >= 0 && chunk.cumulative[k] > units) return chunk.from + k;
  }
  return lastSpoken(chunk);
}

/** Weight units at which the next spoken token after `index` starts, or null when `index` is the last one. */
export function nextWordUnits(chunk: Chunk, index: number): number | null {
  for (let k = Math.max(0, index - chunk.from + 1); k < chunk.starts.length; k++) {
    if (chunk.starts[k] >= 0) return k > 0 ? chunk.cumulative[k - 1] : 0;
  }
  return null;
}

/** Cumulative weight spoken before token `index` of the chunk. */
export function unitsBefore(chunk: Chunk, index: number): number {
  const k = index - chunk.from;
  if (k <= 0) return 0;
  return chunk.cumulative[Math.min(k, chunk.cumulative.length) - 1];
}

/** First token of the sentence containing `index` (stops at segment boundaries). */
export function sentenceStart(doc: ReadDoc, index: number): number {
  const { tokens } = doc;
  if (index <= 0 || tokens.length === 0) return 0;
  let i = Math.min(index, tokens.length - 1);
  const segment = tokens[i].segment;
  while (i > 0) {
    const previous = tokens[i - 1];
    if (previous.segment !== segment || endsSentence(previous.text)) break;
    i--;
  }
  return i;
}
