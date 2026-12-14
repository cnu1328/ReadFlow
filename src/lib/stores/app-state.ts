import { THEME_STORAGE_KEY } from "@/lib/constants";
import type { InputFormat } from "@/lib/document/types";
import type { Gender } from "@/lib/speech/voices";
import { createPersistedStore, isRecord } from "./persisted";

export type ReaderFont = "serif" | "sans";
export type ThemePreference = "light" | "dark" | "system";
export type View = "edit" | "read";

export interface Settings {
  /** Saved voice id (voiceURI); null means "pick the best one". */
  voiceId: string | null;
  /** Preferred voice gender, when the device offers a choice. */
  gender: Gender | null;
  rate: number;
  font: ReaderFont;
  fontSize: number;
  /** Auto-scroll to keep the spoken word in view. */
  follow: boolean;
  /** Tint the sentence being read. */
  sentenceHighlight: boolean;
  /** Read code blocks aloud (otherwise they are shown but skipped). */
  readCode: boolean;
  format: InputFormat;
}

export const DEFAULT_SETTINGS: Settings = {
  voiceId: null,
  gender: null,
  rate: 1,
  font: "serif",
  fontSize: 20,
  follow: true,
  sentenceHighlight: true,
  readCode: false,
  format: "auto",
};

export const RATE_MIN = 0.5;
export const RATE_MAX = 2;
export const FONT_SIZE_MIN = 15;
export const FONT_SIZE_MAX = 28;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

function validateSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return DEFAULT_SETTINGS;
  const number = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const boolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
  return {
    voiceId: typeof raw.voiceId === "string" ? raw.voiceId : null,
    gender: raw.gender === "female" || raw.gender === "male" ? raw.gender : null,
    rate: clamp(number(raw.rate, DEFAULT_SETTINGS.rate), RATE_MIN, RATE_MAX),
    font: oneOf(raw.font, ["serif", "sans"] as const, DEFAULT_SETTINGS.font),
    fontSize: clamp(Math.round(number(raw.fontSize, DEFAULT_SETTINGS.fontSize)), FONT_SIZE_MIN, FONT_SIZE_MAX),
    follow: boolean(raw.follow, DEFAULT_SETTINGS.follow),
    sentenceHighlight: boolean(raw.sentenceHighlight, DEFAULT_SETTINGS.sentenceHighlight),
    readCode: boolean(raw.readCode, DEFAULT_SETTINGS.readCode),
    format: oneOf(raw.format, ["auto", "markdown", "plain"] as const, DEFAULT_SETTINGS.format),
  };
}

export const settingsStore = createPersistedStore("readflow:settings", DEFAULT_SETTINGS, validateSettings);

export interface Session {
  text: string;
  view: View;
}

const DEFAULT_SESSION: Session = { text: "", view: "edit" };

export const sessionStore = createPersistedStore(
  "readflow:session",
  DEFAULT_SESSION,
  (raw) =>
    isRecord(raw)
      ? {
          text: typeof raw.text === "string" ? raw.text : "",
          view: raw.view === "read" && typeof raw.text === "string" && raw.text.trim() ? "read" : "edit",
        }
      : DEFAULT_SESSION,
  { debounceMs: 400 },
);

export interface SavedPosition {
  /** `ReadDoc.key` of the document the position belongs to. */
  key: string;
  /** Token index to resume from. */
  index: number;
}

const NO_POSITION: SavedPosition = { key: "", index: 0 };

/** Last reading position, so a reload resumes where reading stopped. Not subscribed by the UI. */
export const positionStore = createPersistedStore<SavedPosition>(
  "readflow:position",
  NO_POSITION,
  (raw) =>
    isRecord(raw) && typeof raw.key === "string" && Number.isInteger(raw.index) && (raw.index as number) >= 0
      ? { key: raw.key, index: raw.index as number }
      : NO_POSITION,
  { debounceMs: 1500 },
);

export const themeStore = createPersistedStore<ThemePreference>(THEME_STORAGE_KEY, "system", (raw) =>
  oneOf(raw, ["light", "dark", "system"] as const, "system"),
);
