import { describe, expect, it } from "vitest";
import type { VoiceLike } from "./types";
import { cleanLabel, groupByRegion, inferGender, listEnglishVoices, pickVoice } from "./voices";

const voice = (name: string, lang: string, extra: Partial<VoiceLike> = {}): VoiceLike => ({
  name,
  lang,
  voiceURI: extra.voiceURI ?? name,
  localService: extra.localService ?? true,
  default: extra.default ?? false,
});

describe("inferGender", () => {
  it("uses explicit words and well-known voice names", () => {
    expect(inferGender("Google UK English Female")).toBe("female");
    expect(inferGender("Google UK English Male")).toBe("male");
    expect(inferGender("Microsoft Aria Online (Natural) - English (United States)")).toBe("female");
    expect(inferGender("Microsoft David - English (United States)")).toBe("male");
    expect(inferGender("Samantha", "com.apple.voice.compact.en-US.Samantha")).toBe("female");
    expect(inferGender("Rishi")).toBe("male");
    expect(inferGender("English United States", "en-us-x-iol-local")).toBe("male");
  });

  it("returns null when unknown", () => {
    expect(inferGender("English (America)")).toBeNull();
  });
});

describe("cleanLabel", () => {
  it("removes vendor noise", () => {
    expect(cleanLabel("Microsoft Aria Online (Natural) - English (United States)")).toBe("Aria (Natural)");
    expect(cleanLabel("Microsoft Heera - English (India)")).toBe("Heera");
    expect(cleanLabel("Samantha")).toBe("Samantha");
  });
});

describe("listEnglishVoices", () => {
  const voices = [
    voice("Bubbles", "en-US"),
    voice("Thomas", "fr-FR"),
    voice("Samantha", "en-US", { default: true }),
    voice("Microsoft Aria Online (Natural) - English (United States)", "en-US", { localService: false }),
    voice("Veena", "en_IN"),
    voice("Daniel", "en-GB"),
  ];

  it("keeps English, drops novelty voices and ranks quality first", () => {
    const options = listEnglishVoices(voices, "en-US");
    expect(options.map((option) => option.label)).toEqual(["Aria (Natural)", "Samantha", "Daniel", "Veena"]);
    expect(options.find((option) => option.label === "Veena")?.lang).toBe("en-IN");
  });

  it("puts the reader's own region first", () => {
    const options = listEnglishVoices(voices, "en-IN");
    expect(groupByRegion(options).map((group) => group.region)).toEqual(["India", "United States", "United Kingdom"]);
  });

  it("picks the saved voice, then locale, then gender preference", () => {
    const options = listEnglishVoices(voices, "en-IN");
    expect(pickVoice(options, { preferredId: "Daniel" })?.label).toBe("Daniel");
    expect(pickVoice(options, { locale: "en-IN" })?.label).toBe("Veena");
    expect(pickVoice(options, { locale: "en-IN", gender: "male" })?.label).toBe("Daniel");
    expect(pickVoice([], {})).toBeNull();
  });
});
