/**
 * A deterministic stand-in for the Web Speech API, used by unit tests (with a
 * plain object as the target) and by Playwright (injected into the page with
 * `page.addInitScript(installFakeSpeech, options)`).
 *
 * The function must stay self-contained: Playwright serializes its source, so
 * it cannot use imports or helpers from outside its own body.
 */
export interface FakeSpeechOptions {
  /** Milliseconds of "speech" per character at rate 1. */
  msPerChar?: number;
  /** Whether utterances fire word `boundary` events. */
  boundaries?: boolean;
  /** Delay before `getVoices()` returns the voices (then `voiceschanged` fires). */
  voicesDelayMs?: number;
  voices?: Array<{ name: string; lang: string; voiceURI?: string; localService?: boolean; default?: boolean }>;
  /**
   * How words are timed. "chars" (default): word k starts at its character
   * offset × `msPerChar`. "natural": like a real voice, each word lasts
   * (letters + 1) × `msPerChar` and punctuation adds a pause. These numbers
   * differ from the engine's own estimate, which has to learn the pace.
   */
  timeline?: "chars" | "natural";
  /** Silence between `start` and the first word, in ms. Not scaled by the rate. */
  leadMs?: number;
  /** Silence between the last word and `end`, in ms. Not scaled by the rate. */
  trailMs?: number;
  /** The voice speeds up by rate^rateExponent instead of by the rate itself (default 1). */
  rateExponent?: number;
}

export interface FakeSpeechLog {
  /** Text of every utterance that started, in order. */
  spoken: string[];
  /** Number of `cancel()` calls. */
  cancels: number;
  /** When each word was actually spoken (`at` from Date.now()), whether or not boundary events are sent. */
  words: Array<{ utterance: number; charIndex: number; text: string; at: number }>;
}

export function installFakeSpeech(options: FakeSpeechOptions = {}, target: Record<string, unknown> = globalThis as never): FakeSpeechLog {
  const msPerChar = options.msPerChar ?? 10;
  const boundaries = options.boundaries ?? true;
  const voicesDelayMs = options.voicesDelayMs ?? 0;
  const timeline = options.timeline ?? "chars";
  const leadMs = options.leadMs ?? 0;
  const trailMs = options.trailMs ?? 0;
  const rateExponent = options.rateExponent ?? 1;
  const voiceList = (
    options.voices ?? [
      { name: "Test Samantha", lang: "en-US", localService: true, default: true },
      { name: "Test Daniel", lang: "en-GB", localService: true },
      { name: "Google UK English Female", lang: "en-GB", localService: false },
    ]
  ).map((voice) => ({
    name: voice.name,
    lang: voice.lang,
    voiceURI: voice.voiceURI ?? voice.name,
    localService: voice.localService ?? true,
    default: voice.default ?? false,
  }));

  const log: FakeSpeechLog = { spoken: [], cancels: 0, words: [] };
  type Handler = ((event: Record<string, unknown>) => void) | null;

  class FakeUtterance {
    text: string;
    lang: string;
    voice: unknown;
    rate: number;
    pitch: number;
    volume: number;
    onstart: Handler;
    onend: Handler;
    onerror: Handler;
    onboundary: Handler;
    onpause: Handler;
    onresume: Handler;
    onmark: Handler;
    listeners: Record<string, Array<(event: Record<string, unknown>) => void>>;
    constructor(text?: string) {
      this.text = text ?? "";
      this.lang = "";
      this.voice = null;
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
      this.onboundary = null;
      this.onpause = null;
      this.onresume = null;
      this.onmark = null;
      this.listeners = {};
    }
    addEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      (this.listeners[type] ??= []).push(listener);
    }
    removeEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== listener);
    }
    dispatch(type: string, event: Record<string, unknown>) {
      const payload = { type, utterance: this, elapsedTime: 0, charIndex: 0, charLength: 0, name: "", ...event };
      const handler = (this as unknown as Record<string, Handler>)[`on${type}`];
      if (handler) handler.call(this, payload);
      for (const listener of this.listeners[type] ?? []) listener.call(this, payload);
    }
  }

  let timers: Array<ReturnType<typeof setTimeout>> = [];
  let queue: FakeUtterance[] = [];
  let current: FakeUtterance | null = null;
  let voicesReady = voicesDelayMs <= 0;
  const voiceListeners: Array<() => void> = [];

  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null as null | (() => void),
    getVoices() {
      return voicesReady ? voiceList.slice() : [];
    },
    speak(utterance: FakeUtterance) {
      queue.push(utterance);
      synth.pending = !!current;
      if (!current) startNext();
    },
    cancel() {
      log.cancels++;
      for (const timer of timers) clearTimeout(timer);
      timers = [];
      const interrupted = current;
      const dropped = queue;
      current = null;
      queue = [];
      synth.speaking = false;
      synth.pending = false;
      if (interrupted) setTimeout(() => interrupted.dispatch("error", { error: "interrupted" }), 0);
      for (const utterance of dropped) setTimeout(() => utterance.dispatch("error", { error: "canceled" }), 0);
    },
    pause() {
      synth.paused = true;
    },
    resume() {
      synth.paused = false;
    },
    addEventListener(type: string, listener: () => void) {
      if (type === "voiceschanged") voiceListeners.push(listener);
    },
    removeEventListener(type: string, listener: () => void) {
      const index = voiceListeners.indexOf(listener);
      if (type === "voiceschanged" && index >= 0) voiceListeners.splice(index, 1);
    },
  };

  function startNext() {
    const utterance = queue.shift() ?? null;
    current = utterance;
    synth.pending = queue.length > 0;
    if (!utterance) {
      synth.speaking = false;
      return;
    }
    synth.speaking = true;
    const perChar = msPerChar / Math.pow(utterance.rate || 1, rateExponent);
    // When each word starts, in ms after `start`, and when the utterance ends.
    const schedule: Array<{ charIndex: number; text: string; at: number }> = [];
    const pattern = /\S+/g;
    let match: RegExpExecArray | null;
    let clock = leadMs;
    while ((match = pattern.exec(utterance.text))) {
      const text = match[0];
      if (timeline === "natural") {
        schedule.push({ charIndex: match.index, text, at: clock });
        const pause = /[.!?]["')\]]*$/.test(text) ? 6 : /[,;:]["')\]]*$/.test(text) ? 4 : 0;
        clock += ((text.match(/[A-Za-z0-9]/g) ?? []).length + 1 + pause) * perChar;
      } else {
        schedule.push({ charIndex: match.index, text, at: leadMs + match.index * perChar });
      }
    }
    const endAt = (timeline === "natural" ? clock : leadMs + utterance.text.length * perChar + 5) + trailMs;
    timers.push(
      setTimeout(() => {
        if (current !== utterance) return;
        log.spoken.push(utterance.text);
        const id = log.spoken.length - 1;
        utterance.dispatch("start", {});
        for (const word of schedule) {
          timers.push(
            setTimeout(() => {
              if (current !== utterance) return;
              log.words.push({ utterance: id, charIndex: word.charIndex, text: word.text, at: Date.now() });
              if (boundaries) {
                utterance.dispatch("boundary", { name: "word", charIndex: word.charIndex, charLength: word.text.length });
              }
            }, word.at),
          );
        }
        timers.push(
          setTimeout(() => {
            if (current !== utterance) return;
            current = null;
            synth.speaking = queue.length > 0;
            utterance.dispatch("end", { charIndex: utterance.text.length });
            // The end handler may already have queued and started the next utterance.
            if (!current) startNext();
          }, endAt),
        );
      }, 5),
    );
  }

  if (!voicesReady) {
    setTimeout(() => {
      voicesReady = true;
      if (synth.onvoiceschanged) synth.onvoiceschanged();
      for (const listener of voiceListeners) listener();
    }, voicesDelayMs);
  }

  Object.defineProperty(target, "speechSynthesis", { value: synth, configurable: true, writable: true });
  Object.defineProperty(target, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true, writable: true });
  Object.defineProperty(target, "__fakeSpeech", { value: log, configurable: true, writable: true });
  return log;
}
