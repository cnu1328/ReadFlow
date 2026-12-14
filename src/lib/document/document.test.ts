import { describe, expect, it } from "vitest";
import { looksLikeMarkdown } from "./detect";
import { countWords, getDoc, parseInput } from "./parse";
import { splitPlainParagraphs } from "./plain";
import type { Block, ReadDoc } from "./types";

function expectConsistent(doc: ReadDoc) {
  doc.tokens.forEach((token, index) => {
    expect(token.index).toBe(index);
    expect(doc.segments[token.segment].text.slice(token.start, token.end)).toBe(token.text);
  });
  for (const segment of doc.segments) {
    for (let i = segment.tokenStart; i < segment.tokenEnd; i++) expect(doc.tokens[i].segment).toBe(segment.id);
  }
}

describe("looksLikeMarkdown", () => {
  it("recognises headings, lists, fences and tables", () => {
    expect(looksLikeMarkdown("# Title\n\nSome text.")).toBe(true);
    expect(looksLikeMarkdown("```js\nconst a = 1;\n```")).toBe(true);
    expect(looksLikeMarkdown("| a | b |\n| --- | --- |\n| 1 | 2 |")).toBe(true);
    expect(looksLikeMarkdown("Intro:\n- one\n- two\n- three")).toBe(true);
  });

  it("recognises chat-style answers with bold text and links", () => {
    expect(looksLikeMarkdown("Here is **the key idea**: read [the docs](https://example.com) first.")).toBe(true);
  });

  it("treats ordinary prose as plain text", () => {
    const prose =
      "The quick brown fox jumps over the lazy dog. It was a bright cold day in April,\n" +
      "and the clocks were striking thirteen. Prices rose 5% in 2024 - a new record.";
    expect(looksLikeMarkdown(prose)).toBe(false);
  });
});

describe("parseInput (markdown)", () => {
  const source = [
    "# Getting started",
    "",
    "Hello **bold** world and `inline code`. See [the guide](https://example.com/guide).",
    "",
    "- [x] done item",
    "- plain item",
    "",
    "> A quoted line.",
    "",
    "| Name | Score |",
    "| :--- | ---: |",
    "| Ada | 10 |",
    "",
    "```ts",
    "const x = 1;",
    "```",
    "",
    "Footnote here.[^1]",
    "",
    "[^1]: The note text.",
  ].join("\n");
  const doc = parseInput(source, "auto");

  it("parses as markdown with the expected block structure", () => {
    expect(doc.format).toBe("markdown");
    expect(doc.blocks.map((block) => block.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "blockquote",
      "table",
      "code",
      "paragraph",
      "footnotes",
    ]);
    expect(doc.title).toBe("Getting started");
  });

  it("keeps token offsets and global indices consistent", () => {
    expectConsistent(doc);
  });

  it("keeps inline formatting as runs over the plain text", () => {
    const paragraph = doc.blocks[1] as Extract<Block, { type: "paragraph" }>;
    const segment = doc.segments[paragraph.segment];
    expect(segment.text).toBe("Hello bold world and inline code. See the guide.");
    const strong = segment.runs.find((run) => run.marks.strong);
    expect(segment.text.slice(strong!.start, strong!.end)).toBe("bold");
    const code = segment.runs.find((run) => run.marks.code);
    expect(segment.text.slice(code!.start, code!.end)).toBe("inline code");
    const link = segment.runs.find((run) => run.marks.link);
    expect(segment.text.slice(link!.start, link!.end)).toBe("the guide");
    expect(segment.atoms).toContainEqual({ kind: "linkOut", at: link!.end, href: "https://example.com/guide" });
  });

  it("marks task list items with a checkbox atom", () => {
    const list = doc.blocks[2] as Extract<Block, { type: "list" }>;
    const first = list.items[0].children[0] as Extract<Block, { type: "paragraph" }>;
    expect(doc.segments[first.segment].atoms[0]).toEqual({ kind: "task", at: 0, checked: true });
  });

  it("groups each table row so it is spoken as one sentence", () => {
    const table = doc.blocks[4] as Extract<Block, { type: "table" }>;
    expect(table.align).toEqual(["left", "right"]);
    const [header, row] = table.rows.map((cells) => cells.map((id) => doc.segments[id]));
    expect(header.map((cell) => cell.text)).toEqual(["Name", "Score"]);
    expect(new Set(row.map((cell) => cell.group)).size).toBe(1);
    expect(row[0].group).not.toBe(header[0].group);
  });

  it("flags code blocks and keeps their text verbatim", () => {
    const code = doc.blocks[5] as Extract<Block, { type: "code" }>;
    expect(code.lang).toBe("ts");
    expect(doc.segments[code.segment]).toMatchObject({ code: true, text: "const x = 1;" });
  });

  it("puts footnotes last in reading order", () => {
    const last = doc.tokens.at(-1)!;
    expect(doc.segments[last.segment].text).toBe("The note text.");
  });

  it("does not let raw HTML through", () => {
    const html = parseInput("# T\n\n<script>alert(1)</script>\n\nText <b>bold</b>.", "markdown");
    const texts = html.segments.map((segment) => segment.text).join(" | ");
    expect(texts).not.toContain("<");
    expect(texts).toContain("Text bold.");
  });
});

describe("parseInput (plain)", () => {
  it("rejoins hard-wrapped lines but keeps real line breaks", () => {
    expect(
      splitPlainParagraphs(
        "This sentence was copied from a PDF and\nwraps onto a second line.\nA new line that starts a sentence.",
      ),
    ).toEqual([
      "This sentence was copied from a PDF and wraps onto a second line.",
      "A new line that starts a sentence.",
    ]);
  });

  it("splits paragraphs on blank lines and keeps list-like lines apart", () => {
    expect(splitPlainParagraphs("First para,\nstill first.\n\nSecond para\n- item one\n- item two")).toEqual([
      "First para, still first.",
      "Second para",
      "- item one",
      "- item two",
    ]);
  });

  it("does not interpret markdown syntax in plain mode", () => {
    const doc = parseInput("Use *stars* and # signs freely.", "plain");
    expect(doc.format).toBe("plain");
    expect(doc.segments[0].text).toBe("Use *stars* and # signs freely.");
    expectConsistent(doc);
  });

  it("counts words, not punctuation", () => {
    const doc = parseInput("Hello — world, again!", "plain");
    expect(doc.tokens).toHaveLength(4);
    expect(doc.wordCount).toBe(3);
    expect(countWords("Hello — world, again!")).toBe(3);
  });
});

describe("getDoc", () => {
  it("returns the same document object for the same input", () => {
    expect(getDoc("Some text.", "auto")).toBe(getDoc("Some text.", "auto"));
    expect(getDoc("Some text.", "auto")).not.toBe(getDoc("Some text.", "plain"));
  });
});
