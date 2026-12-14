import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseInput } from "@/lib/document/parse";
import { type FakeSpeechOptions, installFakeSpeech } from "../../../test/fake-speech";
import { ReadAloudEngine } from "./engine";
import type { SpeechApi, SynthLike, UtteranceLike } from "./types";

const TEXT = "One two three. Four five six.\n\nSeven eight nine.";

function setup(options: FakeSpeechOptions = {}) {
  const target: Record<string, unknown> = {};
  const log = installFakeSpeech({ msPerChar: 10, ...options }, target);
  const synth = target.speechSynthesis as SynthLike;
  const Utterance = target.SpeechSynthesisUtterance as new (text: string) => UtteranceLike;
  const api: SpeechApi = { synth, createUtterance: (text) => new Utterance(text) };
  const engine = new ReadAloudEngine(api, { now: () => Date.now() });
  const words: number[] = [];
  engine.addHighlighter({ onWord: (index) => words.push(index), onSentence: () => {} });
  return { engine, log, words, synth };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ReadAloudEngine", () => {
  it("reads sentence by sentence and highlights every word in order", () => {
    const { engine, log, words } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    expect(engine.getSnapshot().status).toBe("playing");
    vi.advanceTimersByTime(5000);
    expect(log.spoken).toEqual(["One two three.", "Four five six.", "Seven eight nine."]);
    const seen = words.filter((index) => index >= 0);
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(engine.getSnapshot()).toMatchObject({ status: "finished", current: -1, timing: "exact" });
  });

  it("estimates the spoken word when the voice sends no boundary events", () => {
    const { engine, log, words } = setup({ boundaries: false, msPerChar: 60 });
    engine.load(parseInput("Alpha beta gamma delta epsilon zeta.", "plain"));
    engine.play();
    vi.advanceTimersByTime(1200);
    const midway = engine.getSnapshot().current;
    expect(midway).toBeGreaterThan(0);
    vi.advanceTimersByTime(10_000);
    expect(log.spoken).toHaveLength(1);
    expect(new Set(words.filter((index) => index >= 0)).size).toBeGreaterThan(3);
    expect(engine.getSnapshot()).toMatchObject({ status: "finished", timing: "estimated" });
  });

  describe("with a voice that reports no word positions", () => {
    const STORY = [
      "The rain had stopped by noon.",
      "Mira packed her notebook, two pencils, and the old brass compass her grandfather had left her, then walked down to the harbour.",
      "Gulls circled.",
      "The ferry was late again, so she sat on the sea wall and watched the boats come in one by one, engines coughing in the cold air.",
      "A man in a yellow coat waved.",
      "She waved back without thinking, and only later wondered who he was.",
      "When the ferry finally arrived, it was nearly empty.",
      "She chose a seat by the window, opened the notebook, and began to write about the island she had not seen for eleven years.",
      "The engines rumbled.",
      "By the time the cliffs appeared, she had filled four pages.",
    ].join(" ");
    // Like a real voice: its own word durations, silence around every sentence, and faster than asked at high rates.
    const VOICE: FakeSpeechOptions = { boundaries: false, timeline: "natural", msPerChar: 62, leadMs: 40, trailMs: 320, rateExponent: 1.3 };

    /** How late (ms, negative = early) the highlight reached each word the voice said from `since` on. */
    function lags(log: ReturnType<typeof setup>["log"], marks: Array<{ at: number; index: number }>, firstToken: number, since: number) {
      const said = log.words.filter((word) => word.at >= since);
      return said.map((word, i) => {
        const reached = marks.find((mark) => mark.index >= firstToken + i && mark.at >= since);
        return { utterance: word.utterance, lag: reached ? reached.at - word.at : Infinity };
      });
    }

    function start(rate: number) {
      const context = setup(VOICE);
      const marks: Array<{ at: number; index: number }> = [];
      context.engine.addHighlighter({ onWord: (index) => marks.push({ at: Date.now(), index }), onSentence: () => {} });
      context.engine.load(parseInput(STORY, "plain"));
      context.engine.setRate(rate);
      return { ...context, marks };
    }

    it.each([1, 1.5, 2])("keeps the estimated highlight on the spoken word at %s×", (rate) => {
      const { engine, log, marks } = start(rate);
      engine.play();
      vi.advanceTimersByTime(120_000);
      expect(engine.getSnapshot().status).toBe("finished");
      // After three sentences to learn the voice, every word is highlighted within 0.1 s of being spoken.
      const measured = lags(log, marks, 0, 0).filter((word) => word.utterance >= 3);
      expect(measured.length).toBeGreaterThan(50);
      for (const { lag } of measured) {
        expect(lag).toBeLessThan(100);
        expect(lag).toBeGreaterThan(-150);
      }
    });

    it("catches up within a sentence after a speed change", () => {
      const { engine, log, marks } = start(1);
      engine.play();
      while (log.spoken.length < 4) vi.advanceTimersByTime(5);
      vi.advanceTimersByTime(700);
      const firstToken = engine.getSnapshot().current;
      const since = Date.now();
      engine.setRate(1.5);
      vi.advanceTimersByTime(120_000);
      const measured = lags(log, marks, firstToken, since);
      const switched = measured[0].utterance;
      // The rest of the interrupted sentence is spoken at a speed this voice has not used yet; after it, the pace is known.
      const later = measured.filter((word) => word.utterance > switched);
      expect(later.length).toBeGreaterThan(40);
      for (const { lag } of later) expect(lag).toBeLessThan(100);
    });
  });

  it("jumps to a clicked word during playback and ignores events from the cancelled sentence", () => {
    const { engine, log, words } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(40);
    words.length = 0;
    engine.seek(4); // "five"
    vi.advanceTimersByTime(5000);
    expect(log.spoken).toEqual(["One two three.", "five six.", "Seven eight nine."]);
    const seen = words.filter((index) => index >= 0);
    expect(seen[0]).toBe(4);
    expect(Math.min(...seen)).toBe(4);
  });

  it("pauses on the highlighted word and resumes from it", () => {
    const { engine, log } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(60); // "two" starts at 45 ms, "three." at 85 ms
    engine.pause();
    const snapshot = engine.getSnapshot();
    expect(snapshot.status).toBe("paused");
    expect(snapshot.position).toBe(1);
    engine.resume();
    vi.advanceTimersByTime(5000);
    expect(log.spoken[1]).toBe("two three.");
    expect(engine.getSnapshot().status).toBe("finished");
  });

  it("applies a new speed immediately by restarting at the current word", () => {
    const { engine, log } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(60);
    engine.setRate(1.5);
    vi.advanceTimersByTime(5000);
    expect(log.spoken[1]).toBe("two three.");
  });

  it("moves between sentences while paused without speaking", () => {
    const { engine, log } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.next();
    expect(engine.getSnapshot()).toMatchObject({ status: "paused", position: 3, current: 3 });
    engine.next();
    expect(engine.getSnapshot().position).toBe(6);
    engine.previous();
    expect(engine.getSnapshot().position).toBe(3);
    expect(log.spoken).toHaveLength(0);
  });

  it("stop resets to the beginning", () => {
    const { engine } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(300);
    engine.stop();
    expect(engine.getSnapshot()).toMatchObject({ status: "idle", position: 0, current: -1 });
  });

  it("restores a saved position as paused", () => {
    const { engine } = setup();
    engine.load(parseInput(TEXT, "plain"), 4);
    expect(engine.getSnapshot()).toMatchObject({ status: "paused", position: 4, current: 4, sentenceFrom: 4 });
  });

  it("skips code blocks unless reading code is enabled", () => {
    const { engine, log } = setup();
    const doc = parseInput("Before.\n\n```\nlet x = 1;\n```\n\nAfter.", "markdown");
    engine.load(doc);
    engine.play();
    vi.advanceTimersByTime(3000);
    expect(log.spoken).toEqual(["Before.", "After."]);
    engine.setSkipCode(false);
    engine.play(0);
    vi.advanceTimersByTime(3000);
    expect(log.spoken.slice(2)).toEqual(["Before.", "let x = 1;", "After."]);
  });

  it("pauses when another page or the system interrupts speech", () => {
    const { engine, synth } = setup();
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(60);
    synth.cancel(); // not through the engine
    vi.advanceTimersByTime(10);
    expect(engine.getSnapshot()).toMatchObject({ status: "paused", position: 1 });
  });

  it("retries once and then reports an error when speech never starts", () => {
    const { engine, synth } = setup();
    const speak = vi.spyOn(synth, "speak").mockImplementation(() => {});
    engine.load(parseInput(TEXT, "plain"));
    engine.play();
    vi.advanceTimersByTime(4100);
    expect(speak).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(4100);
    expect(engine.getSnapshot().status).toBe("paused");
    expect(engine.getSnapshot().error).toMatch(/didn't start/);
  });
});
