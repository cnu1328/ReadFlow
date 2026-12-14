import { describe, expect, it } from "vitest";
import { DEFAULT_OVERHEAD_SECONDS, DEFAULT_UNITS_PER_SECOND, TimingModel } from "./timing";

/** A voice that speaks `unitsPerSecond × rate^exponent` and adds `overhead` seconds to every utterance. */
function voice(unitsPerSecond: number, overhead: number, exponent = 1) {
  return (rate: number, units: number) => overhead + units / (unitsPerSecond * Math.pow(rate, exponent));
}

/** Sentences of varied length, as in real text. */
const LENGTHS = [24, 70, 41, 130, 58, 19, 96, 45, 150, 33];

function feed(model: TimingModel, key: string, rate: number, seconds: (rate: number, units: number) => number, count = LENGTHS.length) {
  for (let i = 0; i < count; i++) {
    const units = LENGTHS[i % LENGTHS.length];
    model.record(key, rate, units, seconds(rate, units));
  }
}

describe("TimingModel", () => {
  it("starts from a default pace that follows the rate", () => {
    const model = new TimingModel();
    expect(model.pace("v", 1)).toEqual({ unitsPerSecond: DEFAULT_UNITS_PER_SECOND, overhead: DEFAULT_OVERHEAD_SECONDS });
    expect(model.pace("v", 1.5).unitsPerSecond).toBeCloseTo(DEFAULT_UNITS_PER_SECOND * 1.5);
  });

  it("separates the silence around each utterance from the speaking pace", () => {
    const model = new TimingModel();
    feed(model, "v", 1, voice(18, 0.4));
    const pace = model.pace("v", 1);
    expect(pace.unitsPerSecond).toBeGreaterThan(17.3);
    expect(pace.unitsPerSecond).toBeLessThan(18.7);
    expect(pace.overhead).toBeGreaterThan(0.33);
    expect(pace.overhead).toBeLessThan(0.47);
  });

  it("learns each rate separately, for voices that speed up more than asked", () => {
    const model = new TimingModel();
    const seconds = voice(18, 0.3, 1.3);
    feed(model, "v", 1, seconds);
    feed(model, "v", 1.5, seconds);
    const truth = (rate: number) => 18 * Math.pow(rate, 1.3);
    expect(model.pace("v", 1).unitsPerSecond / truth(1)).toBeCloseTo(1, 1);
    expect(model.pace("v", 1.5).unitsPerSecond / truth(1.5)).toBeCloseTo(1, 1);
    // A rate it has not heard yet: interpolated with the learned exponent, not assumed linear.
    const unseen = model.pace("v", 1.25).unitsPerSecond / truth(1.25);
    expect(Math.abs(unseen - 1)).toBeLessThan(0.04);
  });

  it("catches up after one utterance at a new rate", () => {
    const model = new TimingModel();
    const seconds = voice(18, 0.3, 1.3);
    feed(model, "v", 1, seconds);
    const truth = 18 * Math.pow(2, 1.3);
    // Assumed linear before hearing 2×: too slow for this voice.
    expect(model.pace("v", 2).unitsPerSecond / truth).toBeLessThan(0.85);
    model.record("v", 2, 80, seconds(2, 80));
    expect(Math.abs(model.pace("v", 2).unitsPerSecond / truth - 1)).toBeLessThan(0.05);
  });

  it("keeps voices apart", () => {
    const model = new TimingModel();
    feed(model, "fast", 1, voice(24, 0.1));
    feed(model, "slow", 1, voice(12, 0.1));
    expect(model.pace("fast", 1).unitsPerSecond).toBeGreaterThan(22);
    expect(model.pace("slow", 1).unitsPerSecond).toBeLessThan(13);
  });

  it("ignores a stray measurement, but follows a voice that really changed", () => {
    const model = new TimingModel();
    feed(model, "v", 1, voice(18, 0.3));
    const before = model.pace("v", 1).unitsPerSecond;
    model.record("v", 1, 60, 12); // a stall: far longer than the voice ever takes
    expect(model.pace("v", 1).unitsPerSecond).toBeCloseTo(before, 6);
    for (let i = 0; i < 3; i++) model.record("v", 1, 60, 0.3 + 60 / 6);
    expect(model.pace("v", 1).unitsPerSecond).toBeLessThan(9);
  });

  it("does not learn from utterances too short to measure", () => {
    const model = new TimingModel();
    model.record("v", 1, 4, 0.2);
    model.record("v", 1, 30, 0.1);
    expect(model.pace("v", 1).unitsPerSecond).toBe(DEFAULT_UNITS_PER_SECOND);
  });

  it("saves what it learned and restores it", () => {
    const changes: number[] = [];
    const model = new TimingModel(undefined, () => changes.push(1));
    feed(model, "v", 1.5, voice(20, 0.25, 1.2));
    expect(changes.length).toBe(LENGTHS.length);
    const restored = new TimingModel(JSON.parse(JSON.stringify(model.toJSON())));
    expect(restored.pace("v", 1.5).unitsPerSecond).toBeCloseTo(model.pace("v", 1.5).unitsPerSecond, 3);
    expect(restored.pace("v", 1.5).overhead).toBeCloseTo(model.pace("v", 1.5).overhead, 3);
  });

  it("ignores saved data it does not understand", () => {
    for (const saved of ["junk", null, { v: 2 }, { v: 1, voices: { v: { used: 1, rates: { "100": [1, "a", 2, 3, 4] } } } }]) {
      expect(new TimingModel(saved).pace("v", 1).unitsPerSecond).toBe(DEFAULT_UNITS_PER_SECOND);
    }
  });
});
