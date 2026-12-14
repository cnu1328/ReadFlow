"use client";

import { Volume2 } from "lucide-react";
import { Button, Chip } from "@/components/ui/controls";
import type { WordTiming } from "@/lib/speech/engine";
import type { VoiceState } from "@/lib/speech/voice-store";
import { type Gender, groupByRegion, type VoiceOption } from "@/lib/speech/voices";

const GENDER_LABEL: Record<Gender, string> = { female: "Female", male: "Male" };

export function VoicePanel({
  voices,
  selected,
  gender,
  timing,
  onSelect,
  onGender,
  onPreview,
}: {
  voices: VoiceState;
  selected: VoiceOption | null;
  gender: Gender | null;
  timing: WordTiming;
  onSelect: (id: string) => void;
  onGender: (gender: Gender | null) => void;
  onPreview: () => void;
}) {
  const { status, options } = voices;
  const has = (g: Gender) => options.some((option) => option.gender === g);
  const filtered = gender ? options.filter((option) => option.gender === gender) : options;
  const groups = groupByRegion(filtered.length > 0 ? filtered : options);

  return (
    <div className="space-y-4">
      {status === "loading" ? <p className="text-sm text-ink-2">Looking for voices on this device…</p> : null}
      {status === "unsupported" ? (
        <p className="text-sm text-ink-2">This browser cannot read aloud. Try Chrome, Edge or Safari.</p>
      ) : null}
      {status === "none" ? (
        <p className="text-sm text-ink-2">
          No English voices were found, so the browser&apos;s default voice is used. Installing a system voice, or
          using Chrome or Edge, gives you more choices.
        </p>
      ) : null}

      {options.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Voice type">
            <Chip on={!gender} onClick={() => onGender(null)}>
              Any voice
            </Chip>
            {(["female", "male"] as const).map((g) => (
              <Chip
                key={g}
                on={gender === g}
                disabled={!has(g)}
                title={has(g) ? undefined : `No ${g} voice is available on this device`}
                onClick={() => onGender(gender === g ? null : g)}
              >
                {GENDER_LABEL[g]}
              </Chip>
            ))}
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-3">Voice</span>
            <select className="rf-select" value={selected?.id ?? ""} onChange={(event) => onSelect(event.target.value)}>
              {groups.map((group) => (
                <optgroup key={group.region} label={group.region}>
                  {group.options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                      {option.gender ? ` · ${GENDER_LABEL[option.gender]}` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <div className="flex items-center justify-between gap-3">
            <Button size="sm" onClick={onPreview}>
              <Volume2 size={16} aria-hidden="true" /> Preview
            </Button>
            {timing !== "unknown" ? (
              <span className="text-right text-xs text-ink-3">
                Word timing: {timing === "exact" ? "exact" : "estimated for this voice"}
              </span>
            ) : null}
          </div>
        </>
      ) : null}

      <p className="text-xs leading-relaxed text-ink-3">
        Voices come from your device and browser, so the list differs between computers and phones.
      </p>
    </div>
  );
}
