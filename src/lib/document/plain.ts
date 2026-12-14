import { type DocBody, DocBuilder } from "./builder";
import type { Block } from "./types";

const ENDS_THOUGHT = /[.!?:;…"”’)\]]$/;
const LIST_LIKE = /^([-•*–▪◦]|\d{1,3}[.)])\s/;
const CONTINUES = /^[a-z(“"'‘]/;

/**
 * Text copied from PDFs and e-mails is often hard-wrapped: one sentence is
 * split over several lines. Join a line to the previous one when the previous
 * line has not finished its thought and the next one carries on in lowercase.
 */
function shouldJoin(previous: string, next: string): boolean {
  if (ENDS_THOUGHT.test(previous)) return false;
  if (LIST_LIKE.test(next)) return false;
  return CONTINUES.test(next) || /[,\-–]$/.test(previous);
}

export function splitPlainParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  for (const chunk of text.split(/\n[ \t]*\n/)) {
    const lines = chunk
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    let current = "";
    for (const line of lines) {
      if (!current) {
        current = line;
      } else if (shouldJoin(current, line)) {
        current = `${current} ${line}`;
      } else {
        paragraphs.push(current);
        current = line;
      }
    }
    if (current) paragraphs.push(current);
  }
  return paragraphs;
}

export function buildPlain(text: string): DocBody {
  const builder = new DocBuilder();
  const blocks: Block[] = splitPlainParagraphs(text.replace(/\t/g, "    ")).map((paragraph) => ({
    type: "paragraph",
    segment: builder.addSegment(paragraph),
  }));
  return builder.finish("plain", blocks);
}
