import type { VoiceLike } from "./types";

export type Gender = "female" | "male";

export interface VoiceOption {
  /** Stable key for storage: voiceURI, or name when the URI is empty. */
  id: string;
  voice: VoiceLike;
  /** Display name without vendor noise ("Microsoft Aria Online (Natural) - English…" → "Aria (Natural)"). */
  label: string;
  /** Normalized BCP-47 tag, e.g. "en-IN". */
  lang: string;
  /** Human region name for grouping, e.g. "India". */
  region: string;
  /** Only set when the voice name makes it clear. */
  gender: Gender | null;
  quality: number;
}

/** Apple's joke voices: not useful for reading. */
const NOVELTY = new Set([
  "albert", "bad news", "bahh", "bells", "boing", "bubbles", "cellos", "good news", "jester", "organ",
  "pipe organ", "superstar", "trinoids", "whisper", "wobble", "zarvox", "deranged", "hysterical",
]);
/** Apple "Eloquence" voices: fine, but robotic. Ranked lower. */
const LOW_QUALITY = new Set(["eddy", "flo", "grandma", "grandpa", "reed", "rocko", "sandy", "shelley"]);

const FEMALE = new Set([
  "aria", "jenny", "michelle", "ana", "ava", "emma", "sonia", "libby", "maisie", "mia", "natasha", "clara",
  "heera", "neerja", "hazel", "susan", "catherine", "linda", "zira", "samantha", "karen", "moira", "tessa",
  "fiona", "veena", "victoria", "allison", "kate", "serena", "nicky", "zoe", "joelle", "noelle", "kathy",
  "princess", "vicki", "agnes", "martha", "flo", "grandma", "sandy", "shelley", "emily", "molly", "leah",
  "rosa", "hayley", "salli", "joanna", "kimberly", "ivy", "kendra", "amy", "nicole", "olivia", "raveena",
  "aditi", "ruth", "isla", "matilda", "karen", "female", "woman",
]);
const MALE = new Set([
  "david", "mark", "guy", "ryan", "christopher", "eric", "roger", "steffan", "william", "thomas", "brian",
  "andrew", "daniel", "alex", "fred", "rishi", "ravi", "prabhat", "george", "james", "oliver", "arthur",
  "aaron", "gordon", "lee", "tom", "ralph", "bruce", "junior", "eddy", "reed", "rocko", "grandpa", "evan",
  "nathan", "richard", "sean", "liam", "connor", "mitchell", "luke", "matthew", "joey", "justin", "kevin",
  "russell", "brandon", "male", "man",
]);
/** Variant codes in Android/Google TTS voice ids such as "en-us-x-iol-local". */
const ANDROID_VARIANTS: Record<string, Gender> = {
  sfg: "female", iob: "female", iog: "female", tpc: "female", tpf: "female", iol: "male", iom: "male",
  tpd: "male", gba: "female", gbc: "female", gbg: "female", gbb: "male", gbd: "male", rjs: "male",
  ahp: "female", cxx: "female", ena: "female", end: "male", afh: "female", aua: "female", auc: "female",
  aub: "male", aud: "male",
};
const KNOWN: Record<string, Gender> = { "google us english": "female" };

const REGIONS: Record<string, string> = {
  US: "United States", GB: "United Kingdom", IN: "India", AU: "Australia", CA: "Canada", IE: "Ireland",
  NZ: "New Zealand", ZA: "South Africa", SG: "Singapore", HK: "Hong Kong", PH: "Philippines", NG: "Nigeria",
  KE: "Kenya", TZ: "Tanzania", GH: "Ghana", PK: "Pakistan", JM: "Jamaica",
};
const REGION_ORDER = ["US", "GB", "IN", "AU", "CA", "IE"];

export function normalizeLang(lang: string): string {
  const [language = "", region] = lang.replace(/_/g, "-").split("-");
  return region ? `${language.toLowerCase()}-${region.toUpperCase()}` : language.toLowerCase();
}

export function isEnglish(voice: Pick<VoiceLike, "lang">): boolean {
  return /^en([-_]|$)/i.test(voice.lang);
}

export function regionCode(lang: string): string {
  return normalizeLang(lang).split("-")[1] ?? "";
}

export function regionLabel(lang: string): string {
  const code = regionCode(lang);
  if (!code) return "English";
  if (REGIONS[code]) return REGIONS[code];
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function inferGender(name: string, uri = ""): Gender | null {
  const lowerName = name.toLowerCase().trim();
  if (KNOWN[lowerName]) return KNOWN[lowerName];
  const words = `${name} ${uri}`.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.includes("female") || words.includes("woman")) return "female";
  if (words.includes("male") || words.includes("man")) return "male";
  const variant = /-x-([a-z]{3})-/.exec(`${uri} ${name}`.toLowerCase());
  if (variant && ANDROID_VARIANTS[variant[1]]) return ANDROID_VARIANTS[variant[1]];
  for (const word of words) {
    if (FEMALE.has(word)) return "female";
    if (MALE.has(word)) return "male";
  }
  return null;
}

export function cleanLabel(name: string): string {
  const cleaned = name
    .replace(/^Microsoft\s+/i, "")
    .replace(/\s+Online\s+\(Natural\)/i, " (Natural)")
    .replace(/\s+-\s+English\b.*$/i, "")
    .trim();
  return cleaned || name;
}

function firstWord(name: string): string {
  return cleanLabel(name).toLowerCase().split(/\s+/)[0] ?? "";
}

export function voiceQuality(voice: VoiceLike): number {
  const name = voice.name.toLowerCase();
  let quality = 0;
  if (/natural|neural/.test(name)) quality += 6;
  if (/premium/.test(name)) quality += 5;
  if (/enhanced/.test(name)) quality += 4;
  if (/^google/.test(name)) quality += 3;
  if (/online/.test(name)) quality += 1;
  if (/espeak|\+|^english \(/.test(name)) quality -= 4;
  if (LOW_QUALITY.has(firstWord(voice.name))) quality -= 3;
  if (voice.localService) quality += 1;
  return quality;
}

function isNovelty(voice: VoiceLike): boolean {
  const name = voice.name.toLowerCase().trim();
  return NOVELTY.has(name) || NOVELTY.has(firstWord(voice.name));
}

export function toVoiceOption(voice: VoiceLike): VoiceOption {
  return {
    id: voice.voiceURI || voice.name,
    voice,
    label: cleanLabel(voice.name),
    lang: normalizeLang(voice.lang),
    region: regionLabel(voice.lang),
    gender: inferGender(voice.name, voice.voiceURI),
    quality: voiceQuality(voice),
  };
}

/** English voices worth offering, best first within each region. */
export function listEnglishVoices(voices: readonly VoiceLike[], locale = "en-US"): VoiceOption[] {
  const seen = new Set<string>();
  const options: VoiceOption[] = [];
  for (const voice of voices) {
    if (!isEnglish(voice) || isNovelty(voice)) continue;
    const option = toVoiceOption(voice);
    if (seen.has(option.id)) continue;
    seen.add(option.id);
    options.push(option);
  }
  const home = regionCode(locale);
  const rank = (option: VoiceOption) => {
    const code = regionCode(option.lang);
    if (code && code === home) return -1;
    const index = REGION_ORDER.indexOf(code);
    return index === -1 ? REGION_ORDER.length : index;
  };
  return options.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.region.localeCompare(b.region) ||
      b.quality - a.quality ||
      a.label.localeCompare(b.label),
  );
}

/** Groups options by region, keeping their order. */
export function groupByRegion(options: readonly VoiceOption[]): Array<{ region: string; options: VoiceOption[] }> {
  const groups: Array<{ region: string; options: VoiceOption[] }> = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.region === option.region) last.options.push(option);
    else groups.push({ region: option.region, options: [option] });
  }
  return groups;
}

export interface VoicePreference {
  preferredId?: string | null;
  gender?: Gender | null;
  locale?: string;
}

/** The saved voice when available; otherwise the best voice for the reader's locale (and gender, if chosen). */
export function pickVoice(options: readonly VoiceOption[], preference: VoicePreference = {}): VoiceOption | null {
  if (options.length === 0) return null;
  if (preference.preferredId) {
    const saved = options.find((option) => option.id === preference.preferredId);
    if (saved && (!preference.gender || saved.gender === preference.gender)) return saved;
  }
  let pool: readonly VoiceOption[] = options;
  if (preference.gender) {
    const matching = options.filter((option) => option.gender === preference.gender);
    if (matching.length > 0) pool = matching;
  }
  const locale = normalizeLang(preference.locale ?? "en-US");
  const localeRegion = regionCode(locale);
  const score = (option: VoiceOption) =>
    option.quality +
    (option.lang === locale ? 8 : 0) +
    (localeRegion && regionCode(option.lang) === localeRegion ? 1 : 0) +
    (option.lang === "en-US" ? 1 : 0) +
    (option.voice.default ? 2 : 0);
  let best = pool[0];
  for (const option of pool) if (score(option) > score(best)) best = option;
  return best;
}
