import type { ReadDoc } from "@/lib/document/types";
import {
  type Chunk,
  firstReadableToken,
  isSkipped,
  maxCharsForRate,
  nextWordUnits,
  type PlanOptions,
  planChunk,
  sentenceStart,
  tokenAtChar,
  tokenAtUnits,
  unitsBefore,
} from "./chunker";
import { TimingModel } from "./timing";
import type { SpeechApi, UtteranceLike, VoiceLike } from "./types";

export type EngineStatus = "idle" | "playing" | "paused" | "finished";
/** Whether the current voice reports word positions ("exact") or they are estimated from timing. */
export type WordTiming = "exact" | "estimated" | "unknown";

export interface EngineSnapshot {
  status: EngineStatus;
  /** Token being spoken (or where playback will resume), -1 for none. */
  current: number;
  /** Token range of the sentence being spoken, -1 for none. */
  sentenceFrom: number;
  sentenceTo: number;
  /** Where Play/Resume starts. */
  position: number;
  error: string | null;
  timing: WordTiming;
}

/** Receives highlight updates directly (outside React) so the reader can update the DOM cheaply. */
export interface HighlightListener {
  onWord(index: number): void;
  onSentence(from: number, to: number): void;
}

export interface EngineOptions {
  now?: () => number;
  /** Language hint used when no voice is selected. */
  fallbackLang?: string;
  /** What is known about how fast each voice speaks (for example restored from storage). */
  timing?: TimingModel;
}

const START_TIMEOUT_MS = 4000;
const RESTART_DELAY_MS = 60;
/** Without a boundary event for this long (at rate 1), estimate the word from elapsed time instead. */
const BOUNDARY_FRESH_MS = 1200;

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "The browser blocked speech until you interact with the page. Press Play to start.",
  "synthesis-unavailable": "No speech engine is available on this device.",
  "audio-busy": "The audio device is busy. Press Play to try again.",
  network: "The online voice could not be reached. Check your connection or pick another voice.",
  "voice-unavailable": "That voice isn't available any more. Pick another voice.",
  "language-unavailable": "That voice isn't available any more. Pick another voice.",
  "text-too-long": "This passage was too long to speak.",
  "synthesis-failed": "The voice failed to speak this passage. Press Play to retry, or pick another voice.",
};

const IDLE: EngineSnapshot = {
  status: "idle",
  current: -1,
  sentenceFrom: -1,
  sentenceTo: -1,
  position: 0,
  error: null,
  timing: "unknown",
};

type Timer = ReturnType<typeof setTimeout>;

/**
 * Reads a `ReadDoc` aloud one sentence at a time and reports the word being
 * spoken.
 *
 * Every transport action (play, seek, pause/resume, speed or voice change)
 * goes through the same path: cancel whatever is speaking, then speak from a
 * token index. Pause remembers the highlighted word and Resume restarts there,
 * which also works on Android, where `speechSynthesis.pause()` does not.
 */
export class ReadAloudEngine {
  private doc: ReadDoc | null = null;
  private snapshot: EngineSnapshot = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly highlighters = new Set<HighlightListener>();
  private readonly timingModel: TimingModel;
  private readonly boundaryVoices = new Map<string, boolean>();
  private voice: VoiceLike | null = null;
  private rate = 1;
  private skipCode = true;
  private generation = 0;
  private active: UtteranceLike | null = null;
  private readonly timers = new Set<Timer>();
  /** Fires when the next word is due, to move an estimated highlight. */
  private progressTimer: Timer | null = null;
  private readonly now: () => number;
  private readonly fallbackLang: string;

  constructor(
    private readonly api: SpeechApi | null,
    options: EngineOptions = {},
  ) {
    this.now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
    this.fallbackLang = options.fallbackLang ?? "en-US";
    this.timingModel = options.timing ?? new TimingModel();
    // Some browsers keep speaking after a reload: start from silence.
    try {
      api?.synth.cancel();
    } catch {
      /* ignore */
    }
  }

  get supported(): boolean {
    return this.api !== null;
  }

  get document(): ReadDoc | null {
    return this.doc;
  }

  // ---------------------------------------------------------------- store API

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): EngineSnapshot => this.snapshot;

  addHighlighter(listener: HighlightListener): () => void {
    this.highlighters.add(listener);
    listener.onSentence(this.snapshot.sentenceFrom, this.snapshot.sentenceTo);
    listener.onWord(this.snapshot.current);
    return () => {
      this.highlighters.delete(listener);
    };
  }

  // ------------------------------------------------------------ configuration

  setVoice(voice: VoiceLike | null): void {
    const same = (voice?.voiceURI ?? null) === (this.voice?.voiceURI ?? null) && voice?.name === this.voice?.name;
    this.voice = voice;
    if (same) return;
    this.update({ timing: this.timingFor(this.voiceKey()) });
    this.restartIfPlaying();
  }

  setRate(rate: number): void {
    const next = Math.min(2, Math.max(0.5, Math.round(rate * 100) / 100));
    if (next === this.rate) return;
    this.rate = next;
    this.restartIfPlaying();
  }

  setSkipCode(skip: boolean): void {
    this.skipCode = skip;
  }

  // ----------------------------------------------------------------- document

  /** Shows a new document. A position > 0 restores a saved reading position (paused there). */
  load(doc: ReadDoc, position = 0): void {
    this.halt();
    this.doc = doc;
    const options = this.planOptions();
    const target = position > 0 ? firstReadableToken(doc, Math.min(position, doc.tokens.length - 1), options) : 0;
    const chunk = position > 0 && target < doc.tokens.length ? planChunk(doc, target, options) : null;
    if (chunk) {
      this.update({
        status: "paused",
        position: target,
        current: target,
        sentenceFrom: chunk.from,
        sentenceTo: chunk.to,
        error: null,
      });
    } else {
      this.update({ ...IDLE, timing: this.snapshot.timing });
    }
    this.emitHighlight();
  }

  // ---------------------------------------------------------------- transport

  /** Starts reading at token `from` (default: the saved position, or the beginning after the end). */
  play(from?: number): void {
    const doc = this.doc;
    if (!doc || !this.api) return;
    const start = from ?? (this.snapshot.status === "finished" ? 0 : this.snapshot.position);
    const busy = this.halt();
    const generation = this.generation;
    this.update({ status: "playing", position: Math.max(0, start), error: null });
    // Speak synchronously when possible: iOS only allows speech that starts inside a tap.
    if (busy) this.later(() => this.speakFrom(start, generation), RESTART_DELAY_MS);
    else this.speakFrom(start, generation);
  }

  pause(): void {
    if (this.snapshot.status !== "playing") return;
    this.halt();
    const position = this.snapshot.current >= 0 ? this.snapshot.current : this.snapshot.position;
    this.update({ status: "paused", position });
  }

  resume(): void {
    if (this.snapshot.status !== "playing") this.play();
  }

  toggle(): void {
    if (this.snapshot.status === "playing") this.pause();
    else this.resume();
  }

  stop(): void {
    this.halt();
    this.update({ status: "idle", position: 0, current: -1, sentenceFrom: -1, sentenceTo: -1, error: null });
    this.emitHighlight();
  }

  /** Reads from the given word through the rest of the document. */
  seek(index: number): void {
    this.play(index);
  }

  next(): void {
    const doc = this.doc;
    if (!doc) return;
    const options = this.planOptions();
    const chunk = planChunk(doc, this.cursor(), options);
    if (!chunk) return;
    const target = firstReadableToken(doc, chunk.to, options);
    if (target < doc.tokens.length) this.moveTo(target);
  }

  previous(): void {
    const doc = this.doc;
    if (!doc || doc.tokens.length === 0) return;
    const options = this.planOptions();
    const base = this.cursor();
    let start = sentenceStart(doc, base);
    if (base - start < 2 && start > 0) start = sentenceStart(doc, start - 1);
    while (start > 0 && isSkipped(doc.segments[doc.tokens[start].segment], options)) {
      start = sentenceStart(doc, doc.segments[doc.tokens[start].segment].tokenStart - 1);
    }
    this.moveTo(start);
  }

  /** Plays a short sample with the given voice (pausing the reading first). */
  preview(voice: VoiceLike | null, text: string): void {
    if (!this.api) return;
    const busy = this.api.synth.speaking || this.api.synth.pending;
    if (this.snapshot.status === "playing") this.pause();
    else this.halt();
    const speak = () => {
      const utterance = this.api!.createUtterance(text);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = this.fallbackLang;
      }
      utterance.rate = this.rate;
      if (this.api!.synth.paused) this.api!.synth.resume();
      this.api!.synth.speak(utterance);
    };
    if (busy) this.later(speak, RESTART_DELAY_MS);
    else speak();
  }

  /** Silences speech, for example when the page is being hidden for good. */
  silence(): void {
    if (this.snapshot.status === "playing") this.pause();
    else this.halt();
  }

  // ---------------------------------------------------------------- internals

  private planOptions(): PlanOptions {
    return { skipCode: this.skipCode, maxChars: maxCharsForRate(this.rate) };
  }

  private cursor(): number {
    return this.snapshot.current >= 0 ? this.snapshot.current : this.snapshot.position;
  }

  private voiceKey(): string {
    return this.voice ? `${this.voice.voiceURI}|${this.voice.name}` : "default";
  }

  private timingFor(voiceKey: string): "exact" | "estimated" | "unknown" {
    const known = this.boundaryVoices.get(voiceKey);
    return known === undefined ? "unknown" : known ? "exact" : "estimated";
  }

  private restartIfPlaying(): void {
    if (this.snapshot.status === "playing") this.play(this.cursor());
  }

  private moveTo(index: number): void {
    if (this.snapshot.status === "playing") {
      this.play(index);
      return;
    }
    const doc = this.doc;
    if (!doc) return;
    const options = this.planOptions();
    const target = firstReadableToken(doc, index, options);
    const chunk = planChunk(doc, target, options);
    if (!chunk) return;
    this.update({ status: "paused", position: target, sentenceFrom: chunk.from, sentenceTo: chunk.to });
    this.emitSentence(chunk.from, chunk.to);
    this.setCurrent(target);
  }

  /** Cancels speech and pending work, keeping the position. Returns true if something was speaking. */
  private halt(): boolean {
    this.generation++;
    this.active = null;
    this.clearTimers();
    if (!this.api) return false;
    const { synth } = this.api;
    const busy = synth.speaking || synth.pending;
    if (busy || synth.paused) synth.cancel();
    return busy;
  }

  private finish(): void {
    this.halt();
    this.update({ status: "finished", position: 0, current: -1, sentenceFrom: -1, sentenceTo: -1 });
    this.emitHighlight();
  }

  private fail(position: number, error: string): void {
    this.halt();
    this.update({ status: "paused", position, error: ERROR_MESSAGES[error] ?? `Speech stopped unexpectedly (${error}).` });
  }

  private speakFrom(from: number, generation: number, attempt = 0): void {
    if (generation !== this.generation || !this.doc || !this.api) return;
    const api = this.api;
    const chunk: Chunk | null = planChunk(this.doc, from, this.planOptions());
    if (!chunk) {
      this.finish();
      return;
    }

    this.update({ position: chunk.from, sentenceFrom: chunk.from, sentenceTo: chunk.to });
    this.emitSentence(chunk.from, chunk.to);
    this.setCurrent(chunk.from);

    if (!chunk.text) {
      // Nothing audible here (for example a line of emoji): move on.
      this.speakFrom(chunk.to, generation);
      return;
    }

    const utterance = api.createUtterance(chunk.text);
    if (this.voice) {
      utterance.voice = this.voice;
      utterance.lang = this.voice.lang;
    } else {
      utterance.lang = this.fallbackLang;
    }
    utterance.rate = this.rate;

    const voiceKey = this.voiceKey();
    const rate = this.rate;
    // How fast this voice speaks at this rate, learned from the utterances it has finished.
    const pace = this.timingModel.pace(voiceKey, rate);
    const unitsPerMs = pace.unitsPerSecond / 1000;
    const boundaryFreshMs = BOUNDARY_FRESH_MS / rate;
    let startedAt = -1;
    let lastBoundaryAt = -1;
    let anchorUnits = 0;
    let anchorAt = -1;
    let stallChecks = 0;

    const isActive = () => this.active === utterance && generation === this.generation;

    const onStall = () => {
      if (!isActive()) return;
      if (api.synth.speaking && stallChecks++ < 1) {
        this.later(onStall, 8000);
        return;
      }
      // The browser stopped without telling us (a known Chrome issue): continue with the next sentence.
      this.stopProgress();
      this.active = null;
      api.synth.cancel();
      this.later(() => this.speakFrom(chunk.to, generation), RESTART_DELAY_MS);
    };

    /**
     * Moves the highlight to the word the voice has reached by now (estimated
     * from the elapsed time), then sleeps until the next word is due, so the
     * highlight changes exactly on time rather than on a polling tick.
     * Boundary events from the voice take precedence while they keep coming.
     */
    const advance = () => {
      if (!isActive()) return;
      const time = this.now();
      if (lastBoundaryAt >= 0 && time - lastBoundaryAt < boundaryFreshMs) {
        this.scheduleProgress(advance, lastBoundaryAt + boundaryFreshMs - time);
        return;
      }
      const units = anchorUnits + (time - anchorAt) * unitsPerMs;
      const index = tokenAtUnits(chunk, units);
      if (index > this.snapshot.current) this.setCurrent(index);
      const next = nextWordUnits(chunk, index);
      // After the last word, the `end` event moves on to the next utterance.
      if (next !== null) this.scheduleProgress(advance, (next - units) / unitsPerMs);
    };

    const markStarted = () => {
      startedAt = this.now();
      anchorAt = startedAt;
      anchorUnits = 0;
      const expectedMs = (pace.overhead + chunk.totalUnits / pace.unitsPerSecond) * 1000;
      this.later(onStall, expectedMs * 2.5 + 4000);
    };

    utterance.onstart = () => {
      if (!isActive() || startedAt >= 0) return;
      markStarted();
      advance();
    };

    utterance.onboundary = (event) => {
      if (!isActive()) return;
      if (event.name && event.name !== "word") return;
      if (typeof event.charIndex !== "number") return;
      if (startedAt < 0) {
        // Speaking without a `start` event: treat the first word as the start.
        markStarted();
        this.scheduleProgress(advance, boundaryFreshMs);
      }
      lastBoundaryAt = this.now();
      if (this.boundaryVoices.get(voiceKey) !== true) {
        this.boundaryVoices.set(voiceKey, true);
        this.update({ timing: "exact" });
      }
      const index = tokenAtChar(chunk, event.charIndex);
      anchorUnits = unitsBefore(chunk, index);
      anchorAt = lastBoundaryAt;
      this.setCurrent(index);
    };

    utterance.onend = () => {
      if (!isActive()) return;
      this.clearTimers();
      this.active = null;
      if (startedAt >= 0) {
        this.timingModel.record(voiceKey, rate, chunk.totalUnits, (this.now() - startedAt) / 1000);
        if (lastBoundaryAt < 0 && chunk.words >= 4 && !this.boundaryVoices.has(voiceKey)) {
          this.boundaryVoices.set(voiceKey, false);
          this.update({ timing: "estimated" });
        }
      }
      this.speakFrom(chunk.to, generation);
    };

    utterance.onerror = (event) => {
      if (!isActive()) return;
      const error = event.error ?? "unknown";
      const position = this.snapshot.current >= 0 ? this.snapshot.current : chunk.from;
      if (error === "interrupted" || error === "canceled") {
        // Stopped by the system or another page: pause where we were.
        this.halt();
        this.update({ status: "paused", position });
        return;
      }
      this.fail(position, error);
    };

    this.active = utterance;
    this.later(() => {
      if (!isActive() || startedAt >= 0) return;
      // The browser never started this utterance (a known hiccup). Retry once, then give up.
      this.active = null;
      api.synth.cancel();
      if (attempt === 0) {
        this.later(() => this.speakFrom(chunk.from, generation, 1), RESTART_DELAY_MS);
      } else {
        this.halt();
        this.update({
          status: "paused",
          position: chunk.from,
          error: "Speech didn't start. Check that a voice is installed and the volume is on, then press Play.",
        });
      }
    }, START_TIMEOUT_MS);

    if (api.synth.paused) api.synth.resume();
    api.synth.speak(utterance);
  }

  private setCurrent(index: number): void {
    if (index === this.snapshot.current) return;
    this.update({ current: index });
    for (const listener of this.highlighters) listener.onWord(index);
  }

  private emitSentence(from: number, to: number): void {
    for (const listener of this.highlighters) listener.onSentence(from, to);
  }

  private emitHighlight(): void {
    this.emitSentence(this.snapshot.sentenceFrom, this.snapshot.sentenceTo);
    for (const listener of this.highlighters) listener.onWord(this.snapshot.current);
  }

  private update(partial: Partial<EngineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) listener();
  }

  private later(callback: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      callback();
    }, ms);
    this.timers.add(timer);
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.stopProgress();
  }

  private scheduleProgress(callback: () => void, ms: number): void {
    this.stopProgress();
    // One millisecond late rather than early, so the timer lands just past the word boundary.
    this.progressTimer = setTimeout(
      () => {
        this.progressTimer = null;
        callback();
      },
      Math.max(1, Math.ceil(ms) + 1),
    );
  }

  private stopProgress(): void {
    if (this.progressTimer !== null) clearTimeout(this.progressTimer);
    this.progressTimer = null;
  }
}
