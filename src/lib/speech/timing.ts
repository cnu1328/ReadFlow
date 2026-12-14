/** ≈165 words per minute at rate 1 (an average word plus its gap and pauses ≈ 6 units). */
export const DEFAULT_UNITS_PER_SECOND = 16;
/** Seconds an utterance takes beyond its words (silence before and after, audio start-up), until measured. */
export const DEFAULT_OVERHEAD_SECONDS = 0.15;

/** How much each new utterance outweighs the previous one: roughly the last ten count. */
const DECAY = 0.9;
/**
 * Strength of the overhead prior, in utterances. Weak, because utterance
 * lengths pin the overhead down only loosely: a stronger prior would drag it
 * towards the default and make the pace too slow.
 */
const OVERHEAD_PRIOR = 0.3;
/**
 * The overhead learned at other rates is a much better guess (it barely
 * depends on the rate), so it counts for more: this much per utterance
 * measured there, up to `MAX_OVERHEAD_PRIOR`.
 */
const OVERHEAD_PRIOR_PER_UTTERANCE = 0.3;
const MAX_OVERHEAD_PRIOR = 3;
/** Strength of the pace prior, in utterances of `REF_UNITS`. Weak: one measurement mostly replaces it. */
const PACE_PRIOR = 0.1;
const REF_UNITS = 60;
const MAX_OVERHEAD_SECONDS = 1.2;
const MIN_UNITS_PER_SECOND = 3;
const MAX_UNITS_PER_SECOND = 90;
/** Shorter utterances say little about the pace and are easily distorted by event latency. */
const MIN_UNITS = 8;
const MIN_SECONDS = 0.25;
const MAX_VOICES = 16;
const MAX_RATES_PER_VOICE = 12;

/** Speaking speed of a voice at one rate. */
export interface Pace {
  /** Units (see `tokenWeight`) spoken per second while the voice is talking. */
  unitsPerSecond: number;
  /** Fixed seconds per utterance on top of the words. */
  overhead: number;
}

/** Decayed sums over recent utterances: weight, Σu, Σu², Σs, Σu·s (u = units, s = seconds). */
type Sums = [number, number, number, number, number];

interface VoiceData {
  used: number;
  /** Keyed by rate in hundredths (1.25 → 125). */
  rates: Map<number, Sums>;
  /** Consecutive implausible measurements per rate (not saved). */
  misses: Map<number, number>;
}

interface Fit {
  key: number;
  rate: number;
  weight: number;
  overhead: number;
  unitsPerSecond: number;
}

/** The JSON form of a `TimingModel`, for localStorage. */
export interface SavedTiming {
  v: 1;
  voices: Record<string, { used: number; rates: Record<string, number[]> }>;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const rateKey = (rate: number) => Math.round(rate * 100);
const round = (value: number) => Number(value.toPrecision(6));

/**
 * Fits `seconds = overhead + secondsPerUnit × units` to the utterances in
 * `sums`, pulled towards the priors when there is little data (ridge
 * regression with two unknowns, solved directly).
 */
function fit(
  sums: Sums,
  overheadPrior: number,
  secondsPerUnitPrior: number,
  overheadWeight = OVERHEAD_PRIOR,
): { overhead: number; secondsPerUnit: number } {
  const [w, su, suu, ss, sus] = sums;
  const la = overheadWeight;
  const lb = PACE_PRIOR * REF_UNITS * REF_UNITS;
  const s0 = w + la;
  const s2 = suu + lb;
  const t0 = ss + la * overheadPrior;
  const t1 = sus + lb * secondsPerUnitPrior;
  const det = s0 * s2 - su * su; // > 0: Cauchy–Schwarz plus the priors
  const meanSeconds = w > 0 ? ss / w : Infinity;
  const overhead = clamp((t0 * s2 - su * t1) / det, 0, Math.min(MAX_OVERHEAD_SECONDS, meanSeconds / 2));
  // The best pace for that overhead.
  const secondsPerUnit = clamp((t1 - su * overhead) / s2, 1 / MAX_UNITS_PER_SECOND, 1 / MIN_UNITS_PER_SECOND);
  return { overhead, secondsPerUnit };
}

/**
 * Pace at `rate` from the paces measured at other rates. Voices rarely speed
 * up in proportion to the requested rate, so with two measured rates the
 * exponent of `pace ∝ rate^k` is learned; with one, k = 1.
 */
function extrapolate(fits: Fit[], rate: number): number {
  const distance = (fit: Fit) => Math.abs(Math.log(fit.rate / rate));
  const sorted = [...fits].sort((a, b) => distance(a) - distance(b) || b.weight - a.weight);
  const nearest = sorted[0];
  let exponent = 1;
  const other = sorted.find((fit) => fit.weight >= 1 && Math.abs(Math.log(fit.rate / nearest.rate)) > 0.05);
  if (other && nearest.weight >= 1) {
    exponent = clamp(Math.log(nearest.unitsPerSecond / other.unitsPerSecond) / Math.log(nearest.rate / other.rate), 0.5, 2);
  }
  return nearest.unitsPerSecond * Math.pow(rate / nearest.rate, exponent);
}

/**
 * Learns how fast each voice really speaks at each rate, from the measured
 * duration of every finished utterance, so the estimated word highlight keeps
 * pace with voices that do not report word positions.
 *
 * An utterance takes `overhead + units / unitsPerSecond` seconds. The fixed
 * overhead (silence around the words, audio start-up) is separated from the
 * speaking pace by comparing utterances of different lengths; counting it as
 * speech would make the highlight fall behind within every sentence, more so
 * at higher rates. Paces are kept per rate because voices do not speed up
 * linearly with the requested rate.
 */
export class TimingModel {
  private readonly voices = new Map<string, VoiceData>();
  private clock = 0;

  constructor(
    saved?: unknown,
    private readonly onChange?: () => void,
  ) {
    this.restore(saved);
  }

  pace(voiceKey: string, rate: number): Pace {
    const key = rateKey(rate);
    const voice = this.voices.get(voiceKey);
    // What the voice's other rates suggest for this one.
    const others: Fit[] = [];
    for (const [otherKey, sums] of voice?.rates ?? []) {
      if (otherKey === key) continue;
      const otherRate = otherKey / 100;
      const result = fit(sums, DEFAULT_OVERHEAD_SECONDS, 1 / (DEFAULT_UNITS_PER_SECOND * otherRate));
      others.push({ key: otherKey, rate: otherRate, weight: sums[0], overhead: result.overhead, unitsPerSecond: 1 / result.secondsPerUnit });
    }
    let overhead = DEFAULT_OVERHEAD_SECONDS;
    let overheadWeight = OVERHEAD_PRIOR;
    let unitsPerSecond = DEFAULT_UNITS_PER_SECOND * rate;
    if (others.length > 0) {
      // The overhead hardly depends on the rate; the pace does, and not linearly.
      const total = others.reduce((sum, other) => sum + other.weight, 0);
      overhead = others.reduce((sum, other) => sum + other.weight * other.overhead, 0) / total;
      overheadWeight = Math.min(MAX_OVERHEAD_PRIOR, OVERHEAD_PRIOR + OVERHEAD_PRIOR_PER_UTTERANCE * total);
      unitsPerSecond = clamp(extrapolate(others, rate), MIN_UNITS_PER_SECOND, MAX_UNITS_PER_SECOND);
    }
    const own = voice?.rates.get(key);
    if (!own) return { unitsPerSecond, overhead };
    const result = fit(own, overhead, 1 / unitsPerSecond, overheadWeight);
    return { unitsPerSecond: 1 / result.secondsPerUnit, overhead: result.overhead };
  }

  /** Expected duration in seconds of an utterance of `units`. */
  expectedSeconds(voiceKey: string, rate: number, units: number): number {
    const { unitsPerSecond, overhead } = this.pace(voiceKey, rate);
    return overhead + units / unitsPerSecond;
  }

  /** Learns from an utterance that was spoken from start to end without interruption. */
  record(voiceKey: string, rate: number, units: number, seconds: number): void {
    if (!(units >= MIN_UNITS) || !(seconds >= MIN_SECONDS) || !(seconds < 120) || !(rate > 0)) return;
    const key = rateKey(rate);
    let voice = this.voices.get(voiceKey);
    if (!voice) {
      voice = { used: 0, rates: new Map(), misses: new Map() };
      this.voices.set(voiceKey, voice);
    }
    const known = voice.rates.get(key);
    if (known && known[0] >= 2) {
      const ratio = seconds / this.expectedSeconds(voiceKey, rate, units);
      if (ratio > 1.8 || ratio < 0.55) {
        // Probably a hiccup (a stall, a slow network). Several in a row mean the voice changed.
        const misses = (voice.misses.get(key) ?? 0) + 1;
        voice.misses.set(key, misses);
        if (misses < 3) return;
        voice.rates.delete(key);
      }
    }
    voice.misses.delete(key);
    const sums: Sums = voice.rates.get(key) ?? [0, 0, 0, 0, 0];
    for (let i = 0; i < sums.length; i++) sums[i] *= DECAY;
    sums[0] += 1;
    sums[1] += units;
    sums[2] += units * units;
    sums[3] += seconds;
    sums[4] += units * seconds;
    voice.rates.set(key, sums);
    voice.used = ++this.clock;
    this.prune(voice, key);
    this.onChange?.();
  }

  toJSON(): SavedTiming {
    const voices: SavedTiming["voices"] = {};
    for (const [voiceKey, voice] of this.voices) {
      const rates: Record<string, number[]> = {};
      for (const [key, sums] of voice.rates) rates[key] = sums.map(round);
      voices[voiceKey] = { used: voice.used, rates };
    }
    return { v: 1, voices };
  }

  private restore(saved: unknown): void {
    if (!saved || typeof saved !== "object" || (saved as SavedTiming).v !== 1) return;
    const voices = (saved as SavedTiming).voices;
    if (!voices || typeof voices !== "object") return;
    for (const [voiceKey, entry] of Object.entries(voices)) {
      if (!entry || typeof entry !== "object" || !entry.rates || typeof entry.rates !== "object") continue;
      const rates = new Map<number, Sums>();
      for (const [key, sums] of Object.entries(entry.rates)) {
        const rate = Number(key);
        const valid =
          Number.isInteger(rate) &&
          rate >= 10 &&
          rate <= 1000 &&
          Array.isArray(sums) &&
          sums.length === 5 &&
          sums.every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0) &&
          sums[0] > 0;
        if (valid) rates.set(rate, sums.slice() as Sums);
      }
      if (rates.size === 0) continue;
      const used = typeof entry.used === "number" && Number.isFinite(entry.used) ? entry.used : 0;
      this.voices.set(voiceKey, { used, rates, misses: new Map() });
      this.clock = Math.max(this.clock, used);
    }
  }

  private prune(voice: VoiceData, keep: number): void {
    while (voice.rates.size > MAX_RATES_PER_VOICE) {
      let lightest = -1;
      for (const [key, sums] of voice.rates) {
        if (key !== keep && (lightest < 0 || sums[0] < voice.rates.get(lightest)![0])) lightest = key;
      }
      voice.rates.delete(lightest);
    }
    while (this.voices.size > MAX_VOICES) {
      let oldest: string | null = null;
      for (const [voiceKey, data] of this.voices) {
        if (oldest === null || data.used < this.voices.get(oldest)!.used) oldest = voiceKey;
      }
      this.voices.delete(oldest!);
    }
  }
}
