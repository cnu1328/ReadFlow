"use client";

import { AArrowDown, AArrowUp, Monitor, Moon, Sun } from "lucide-react";
import { IconButton, Segmented, Switch } from "@/components/ui/controls";
import { useTheme } from "@/hooks/use-theme";
import { FONT_SIZE_MAX, FONT_SIZE_MIN, type Settings } from "@/lib/stores/app-state";

const SHORTCUTS: Array<[string, string]> = [
  ["Space", "Play / pause"],
  ["← →", "Previous / next sentence"],
  ["− +", "Slower / faster"],
  ["Esc", "Stop"],
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-3">{label}</div>
      {children}
    </div>
  );
}

export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}) {
  const { preference, setPreference } = useTheme();
  const size = (next: number) => onChange({ fontSize: Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, next)) });

  return (
    <div className="space-y-5">
      <Field label="Theme">
        <Segmented
          label="Theme"
          value={preference}
          onChange={setPreference}
          className="w-full"
          options={[
            { value: "light", label: <><Sun size={15} aria-hidden="true" /> Light</> },
            { value: "dark", label: <><Moon size={15} aria-hidden="true" /> Dark</> },
            { value: "system", label: <><Monitor size={15} aria-hidden="true" /> Auto</>, title: "Follow the device setting" },
          ]}
        />
      </Field>

      <Field label="Reading font">
        <Segmented
          label="Reading font"
          value={settings.font}
          onChange={(font) => onChange({ font })}
          className="w-full"
          options={[
            { value: "serif", label: <span className="font-serif text-[15px]">Serif</span> },
            { value: "sans", label: <span className="font-sans">Sans-serif</span> },
          ]}
        />
      </Field>

      <Field label={`Text size · ${settings.fontSize}px`}>
        <div className="flex items-center gap-2">
          <IconButton label="Smaller text" onClick={() => size(settings.fontSize - 1)} disabled={settings.fontSize <= FONT_SIZE_MIN}>
            <AArrowDown size={18} />
          </IconButton>
          <input
            type="range"
            className="rf-range flex-1"
            min={FONT_SIZE_MIN}
            max={FONT_SIZE_MAX}
            step={1}
            value={settings.fontSize}
            aria-label="Text size"
            onChange={(event) => size(Number(event.target.value))}
          />
          <IconButton label="Larger text" onClick={() => size(settings.fontSize + 1)} disabled={settings.fontSize >= FONT_SIZE_MAX}>
            <AArrowUp size={18} />
          </IconButton>
        </div>
      </Field>

      <div className="space-y-3 border-t border-line pt-4">
        <Switch
          label="Follow the voice"
          description="Scroll automatically so the spoken word stays in view."
          checked={settings.follow}
          onChange={(follow) => onChange({ follow })}
        />
        <Switch
          label="Highlight the sentence"
          description="Tint the whole sentence being read, not just the word."
          checked={settings.sentenceHighlight}
          onChange={(sentenceHighlight) => onChange({ sentenceHighlight })}
        />
        <Switch
          label="Read code blocks aloud"
          description="Code is always shown; turn this on to hear it too."
          checked={settings.readCode}
          onChange={(readCode) => onChange({ readCode })}
        />
      </div>

      <div className="hidden border-t border-line pt-4 sm:block">
        <div className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-3">Keyboard</div>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-sm">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys} className="contents">
              <dt>
                <kbd className="rf-kbd">{keys}</kbd>
              </dt>
              <dd className="text-ink-2">{action}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
