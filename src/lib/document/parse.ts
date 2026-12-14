import { looksLikeMarkdown } from "./detect";
import { buildMarkdown } from "./markdown";
import { buildPlain } from "./plain";
import type { InputFormat, ReadDoc, ResolvedFormat } from "./types";

export function normalizeInput(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[\u200b\ufeff]/g, "");
}

export function resolveFormat(text: string, format: InputFormat): ResolvedFormat {
  if (format !== "auto") return format;
  return looksLikeMarkdown(text) ? "markdown" : "plain";
}

/** Short, stable fingerprint of a text (FNV-1a), used to match saved positions to documents. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

export function parseInput(text: string, format: InputFormat): ReadDoc {
  const normalized = normalizeInput(text);
  const resolved = resolveFormat(normalized, format);
  const body = resolved === "markdown" ? buildMarkdown(normalized) : buildPlain(normalized);
  return { ...body, key: `${resolved}:${hashText(normalized)}` };
}

let cache: { text: string; format: InputFormat; doc: ReadDoc } | null = null;

/**
 * Memoized `parseInput` for the latest input, so the click handler that starts
 * playback and the reader that renders the text share one document object.
 */
export function getDoc(text: string, format: InputFormat): ReadDoc {
  if (cache && cache.text === text && cache.format === format) return cache.doc;
  const doc = parseInput(text, format);
  cache = { text, format, doc };
  return doc;
}

export function countWords(text: string): number {
  let count = 0;
  for (const match of text.matchAll(/\S+/g)) if (/[\p{L}\p{N}]/u.test(match[0])) count++;
  return count;
}
