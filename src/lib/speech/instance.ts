import { ReadAloudEngine, type EngineSnapshot } from "./engine";
import { getBrowserSpeechApi } from "./types";

let engine: ReadAloudEngine | null = null;

/** The app-wide read-aloud engine. Client only. */
export function getEngine(): ReadAloudEngine {
  if (!engine) {
    const locale = typeof navigator !== "undefined" ? navigator.language : "";
    engine = new ReadAloudEngine(getBrowserSpeechApi(), {
      fallbackLang: /^en\b/i.test(locale) ? locale : "en-US",
    });
  }
  return engine;
}

export const SERVER_ENGINE_SNAPSHOT: EngineSnapshot = {
  status: "idle",
  current: -1,
  sentenceFrom: -1,
  sentenceTo: -1,
  position: 0,
  error: null,
  timing: "unknown",
};
