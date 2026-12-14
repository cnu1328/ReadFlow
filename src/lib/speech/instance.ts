import { ReadAloudEngine, type EngineSnapshot } from "./engine";
import { TimingModel } from "./timing";
import { getBrowserSpeechApi } from "./types";

const TIMING_KEY = "readflow:timing";

let engine: ReadAloudEngine | null = null;

/**
 * The learned speaking pace of each voice, kept in localStorage so the
 * estimated highlight is in step from the first sentence of the next visit.
 */
function createTimingModel(): TimingModel {
  let saved: unknown = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(TIMING_KEY) ?? "null");
  } catch {
    /* unreadable or blocked: start fresh */
  }
  let pending: ReturnType<typeof setTimeout> | null = null;
  const model: TimingModel = new TimingModel(saved, () => {
    if (pending !== null) return;
    pending = setTimeout(() => {
      pending = null;
      try {
        window.localStorage.setItem(TIMING_KEY, JSON.stringify(model.toJSON()));
      } catch {
        /* storage full or blocked: keep learning in memory */
      }
    }, 1000);
  });
  return model;
}

/** The app-wide read-aloud engine. Client only. */
export function getEngine(): ReadAloudEngine {
  if (!engine) {
    const locale = typeof navigator !== "undefined" ? navigator.language : "";
    engine = new ReadAloudEngine(getBrowserSpeechApi(), {
      fallbackLang: /^en\b/i.test(locale) ? locale : "en-US",
      timing: typeof window !== "undefined" ? createTimingModel() : undefined,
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
