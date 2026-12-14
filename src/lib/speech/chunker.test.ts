import { describe, expect, it } from "vitest";
import { parseInput } from "@/lib/document/parse";
import { endsSentence, planChunk, sentenceStart, tokenAtChar, tokenAtUnits } from "./chunker";
import { spokenForm } from "./spoken";

const options = { skipCode: true, maxChars: 160 };

function chunkTexts(text: string, format: "plain" | "markdown" = "plain", opts = options): string[] {
  const doc = parseInput(text, format);
  const texts: string[] = [];
  let from = 0;
  for (let chunk = planChunk(doc, from, opts); chunk; chunk = planChunk(doc, from, opts)) {
    texts.push(chunk.text);
    from = chunk.to;
  }
  return texts;
}

describe("spokenForm", () => {
  it("reads URLs as 'link' and keeps surrounding punctuation", () => {
    expect(spokenForm("https://example.com/a/b?c=d")).toBe("link");
    expect(spokenForm("(www.example.com),")).toBe("(link),");
  });

  it("drops emoji, bullets and markdown leftovers", () => {
    expect(spokenForm("🚀")).toBe("");
    expect(spokenForm("✅Done")).toBe("Done");
    expect(spokenForm("•")).toBe("");
    expect(spokenForm("|")).toBe("");
    expect(spokenForm("**important**")).toBe("important");
    expect(spokenForm("`code`")).toBe("code");
  });

  it("keeps words, numbers and pause punctuation", () => {
    expect(spokenForm("C#")).toBe("C#");
    expect(spokenForm("—")).toBe("—");
    expect(spokenForm("3.14,")).toBe("3.14,");
    expect(spokenForm("&")).toBe("&");
  });
});

describe("endsSentence", () => {
  it("knows common abbreviations and initials", () => {
    expect(endsSentence("home.")).toBe(true);
    expect(endsSentence("“Really?”")).toBe(true);
    expect(endsSentence("Dr.")).toBe(false);
    expect(endsSentence("e.g.")).toBe(false);
    expect(endsSentence("J.")).toBe(false);
  });
});

describe("planChunk", () => {
  it("speaks one sentence at a time and one paragraph at a time", () => {
    expect(chunkTexts("One two three. Four five six! Seven\n\nNew paragraph here")).toEqual([
      "One two three.",
      "Four five six!",
      "Seven",
      "New paragraph here",
    ]);
  });

  it("does not split after abbreviations", () => {
    expect(chunkTexts("Dr. Smith went home. Then he slept.")).toEqual(["Dr. Smith went home.", "Then he slept."]);
  });

  it("starts mid-sentence when asked to", () => {
    const doc = parseInput("One two three. Four five six.", "plain");
    expect(planChunk(doc, 1, options)?.text).toBe("two three.");
  });

  it("splits very long sentences at a clause boundary", () => {
    const long =
      "This sentence keeps going for quite a while, because it has many clauses, and it needs to be split somewhere sensible before it gets too long to speak";
    const texts = chunkTexts(long, "plain", { skipCode: true, maxChars: 60 });
    expect(texts.length).toBeGreaterThan(1);
    expect(texts[0].endsWith(",")).toBe(true);
    expect(texts.join(" ")).toBe(long);
  });

  it("speaks a table row as one utterance with pauses between cells", () => {
    const texts = chunkTexts("| Name | Score |\n| --- | --- |\n| Ada | 10 |", "markdown");
    expect(texts).toEqual(["Name, Score", "Ada, 10"]);
  });

  it("skips code blocks unless reading code is enabled", () => {
    const source = "Before code.\n\n```\nconst x = 1;\n```\n\nAfter code.";
    expect(chunkTexts(source, "markdown")).toEqual(["Before code.", "After code."]);
    expect(chunkTexts(source, "markdown", { skipCode: false, maxChars: 160 })).toEqual([
      "Before code.",
      "const x = 1;",
      "After code.",
    ]);
  });

  it("leaves silent tokens out of the utterance but keeps their indices", () => {
    const doc = parseInput("Launch 🚀 now.", "plain");
    const chunk = planChunk(doc, 0, options)!;
    expect(chunk.text).toBe("Launch now.");
    expect(chunk.starts).toEqual([0, -1, 7]);
  });
});

describe("token mapping", () => {
  const doc = parseInput("Alpha beta, gamma.", "plain");
  const chunk = planChunk(doc, 0, options)!;

  it("maps boundary charIndex to the spoken token", () => {
    expect(tokenAtChar(chunk, 0)).toBe(0);
    expect(tokenAtChar(chunk, 6)).toBe(1);
    expect(tokenAtChar(chunk, 5)).toBe(1); // the space before "beta,"
    expect(tokenAtChar(chunk, 12)).toBe(2);
    expect(tokenAtChar(chunk, 999)).toBe(2);
  });

  it("maps elapsed speech units to tokens", () => {
    expect(tokenAtUnits(chunk, 0)).toBe(0);
    expect(tokenAtUnits(chunk, chunk.cumulative[0])).toBe(1);
    expect(tokenAtUnits(chunk, chunk.totalUnits + 10)).toBe(2);
  });

  it("finds the start of the current sentence", () => {
    const two = parseInput("One two. Three four five.", "plain");
    expect(sentenceStart(two, 4)).toBe(2);
    expect(sentenceStart(two, 1)).toBe(0);
  });
});
