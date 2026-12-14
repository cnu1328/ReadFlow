/**
 * The small part of the Web Speech API that ReadFlow uses. The engine talks to
 * these interfaces (not the browser globals) so tests can run it against a
 * fake speech synthesizer.
 */

export interface SpeechEventLike {
  charIndex?: number;
  name?: string;
  error?: string;
}

export interface VoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

export interface UtteranceLike {
  text: string;
  lang: string;
  voice: VoiceLike | null;
  rate: number;
  pitch: number;
  volume: number;
  onstart: ((event: SpeechEventLike) => void) | null;
  onend: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: SpeechEventLike) => void) | null;
  onboundary: ((event: SpeechEventLike) => void) | null;
}

export interface SynthLike {
  readonly speaking: boolean;
  readonly pending: boolean;
  readonly paused: boolean;
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  pause(): void;
  resume(): void;
  getVoices(): VoiceLike[];
  addEventListener(type: "voiceschanged", listener: () => void): void;
  removeEventListener(type: "voiceschanged", listener: () => void): void;
}

export interface SpeechApi {
  synth: SynthLike;
  createUtterance(text: string): UtteranceLike;
}

/** The browser's speech API, or null when the browser has none (or during prerendering). */
export function getBrowserSpeechApi(): SpeechApi | null {
  if (typeof window === "undefined") return null;
  if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") return null;
  const synth = window.speechSynthesis as unknown as SynthLike;
  const Utterance = window.SpeechSynthesisUtterance;
  return {
    synth,
    createUtterance: (text) => new Utterance(text) as unknown as UtteranceLike,
  };
}
