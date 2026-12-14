import { getBrowserSpeechApi } from "./types";
import { listEnglishVoices, type VoiceOption } from "./voices";

export type VoiceStatus = "loading" | "ready" | "none" | "unsupported";

export interface VoiceState {
  status: VoiceStatus;
  options: VoiceOption[];
}

export const SERVER_VOICE_STATE: VoiceState = { status: "loading", options: [] };

const POLL_MS = 250;
const MAX_POLLS = 16;

let state: VoiceState = SERVER_VOICE_STATE;
let started = false;
const listeners = new Set<() => void>();

function set(next: VoiceState) {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * Voices load asynchronously: Chrome fires `voiceschanged`, Safari sometimes
 * does not, so we also poll for a few seconds.
 */
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const api = getBrowserSpeechApi();
  if (!api) {
    set({ status: "unsupported", options: [] });
    return;
  }
  const locale = navigator.language || "en-US";
  let polls = 0;

  const refresh = () => {
    const all = api.synth.getVoices();
    const options = listEnglishVoices(all, locale);
    const settled = all.length > 0 || polls >= MAX_POLLS;
    const status: VoiceStatus = options.length > 0 ? "ready" : settled ? "none" : "loading";
    const sameIds =
      options.length === state.options.length && options.every((option, i) => option.id === state.options[i].id);
    if (!sameIds || status !== state.status) set({ status, options });
  };

  refresh();
  if (typeof api.synth.addEventListener === "function") {
    api.synth.addEventListener("voiceschanged", refresh);
  } else {
    (api.synth as unknown as { onvoiceschanged: () => void }).onvoiceschanged = refresh;
  }
  const timer = setInterval(() => {
    polls++;
    refresh();
    if (state.status !== "loading" || polls >= MAX_POLLS) clearInterval(timer);
  }, POLL_MS);
}

export function subscribeVoices(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVoiceState(): VoiceState {
  return state;
}
