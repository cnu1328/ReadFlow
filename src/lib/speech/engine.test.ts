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
