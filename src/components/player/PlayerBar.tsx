"use client";

import { AudioLines, Gauge, Pause, Play, RotateCcw, SkipBack, SkipForward, Square } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { cx, IconButton } from "@/components/ui/controls";
import { Sheet } from "@/components/ui/Sheet";
import { useEngineState } from "@/hooks/use-stores";
import type { ReadDoc } from "@/lib/document/types";
import { getEngine } from "@/lib/speech/instance";
import type { VoiceState } from "@/lib/speech/voice-store";
import type { Gender, VoiceOption } from "@/lib/speech/voices";
import type { Settings } from "@/lib/stores/app-state";
import { formatRate, SpeedPanel } from "./SpeedPanel";
import { VoicePanel } from "./VoicePanel";

const PREVIEW_TEXT = "Hello! This is how I sound when I read your text in ReadFlow.";

function timeLeft(minutes: number): string {
  if (minutes < 1) return "under a minute left";
  const rounded = Math.round(minutes);
  return rounded < 60 ? `${rounded} min left` : `${Math.floor(rounded / 60)} h ${rounded % 60} min left`;
}

export function PlayerBar({
  doc,
  settings,
  voices,
  selectedVoice,
  onSettingsChange,
}: {
  doc: ReadDoc;
  settings: Settings;
  voices: VoiceState;
  selectedVoice: VoiceOption | null;
  onSettingsChange: (patch: Partial<Settings>) => void;
}) {
  const state = useEngineState();
  const [panel, setPanel] = useState<"speed" | "voice" | null>(null);
  const engine = getEngine();

  const total = doc.tokens.length;
  const index = state.current >= 0 ? state.current : state.position;
  const progress = state.status === "finished" ? 1 : total > 0 ? Math.min(1, index / total) : 0;
  const playing = state.status === "playing";
  const minutesLeft = (doc.wordCount * (1 - progress)) / (150 * settings.rate);
  const playLabel = playing ? "Pause" : state.status === "paused" ? "Resume" : state.status === "finished" ? "Play again" : "Play";

  const seekFromBar = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    engine.seek(Math.min(total - 1, Math.floor(fraction * total)));
  };

  const toggle = (name: "speed" | "voice") => setPanel((open) => (open === name ? null : name));

  return (
    <>
      <div id="rf-player" className="rf-player" role="region" aria-label="Playback controls">
        <div className="rf-progress" onClick={seekFromBar} title="Jump to this point" aria-hidden="true">
          <div className="rf-progress-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
        <div className="rf-player-row">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <IconButton label="Stop" onClick={() => engine.stop()} disabled={state.status === "idle"}>
              <Square size={18} />
            </IconButton>
            <span className="ml-1 hidden truncate text-xs tabular-nums text-ink-3 sm:block">
              {Math.round(progress * 100)}% · {state.status === "finished" ? "finished" : timeLeft(minutesLeft)}
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <IconButton label="Previous sentence" onClick={() => engine.previous()}>
              <SkipBack size={20} />
            </IconButton>
            <button
              type="button"
              className={cx("rf-play", playing && "is-playing")}
              aria-label={playLabel}
              title={`${playLabel} (Space)`}
              onClick={() => engine.toggle()}
              disabled={!engine.supported}
            >
              {playing ? <Pause size={24} fill="currentColor" /> : state.status === "finished" ? <RotateCcw size={22} /> : <Play size={24} fill="currentColor" className="translate-x-[1px]" />}
            </button>
            <IconButton label="Next sentence" onClick={() => engine.next()}>
              <SkipForward size={20} />
            </IconButton>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
            <button
              type="button"
              className={cx("rf-pill", panel === "speed" && "is-on")}
              aria-controls="rf-speed"
              aria-expanded={panel === "speed"}
              aria-label={`Speed ${formatRate(settings.rate)}`}
              onClick={() => toggle("speed")}
            >
              <Gauge size={16} aria-hidden="true" />
              <span className="tabular-nums">{formatRate(settings.rate)}</span>
            </button>
            <button
              type="button"
              className={cx("rf-pill", panel === "voice" && "is-on")}
              aria-controls="rf-voice"
              aria-expanded={panel === "voice"}
              aria-label={`Voice: ${selectedVoice?.label ?? "browser default"}`}
              onClick={() => toggle("voice")}
            >
              <AudioLines size={16} aria-hidden="true" />
              <span className="hidden max-w-[9rem] truncate md:inline">{selectedVoice?.label ?? "Voice"}</span>
            </button>
          </div>
        </div>
      </div>

      <Sheet id="rf-speed" title="Reading speed" placement="bottom" open={panel === "speed"} onClose={() => setPanel(null)}>
        <SpeedPanel rate={settings.rate} onChange={(rate) => onSettingsChange({ rate })} />
      </Sheet>
      <Sheet id="rf-voice" title="Voice" placement="bottom" open={panel === "voice"} onClose={() => setPanel(null)}>
        <VoicePanel
          voices={voices}
          selected={selectedVoice}
          gender={settings.gender}
          timing={state.timing}
          onSelect={(voiceId) => onSettingsChange({ voiceId })}
          onGender={(gender: Gender | null) => onSettingsChange({ gender })}
          onPreview={() => engine.preview(selectedVoice?.voice ?? null, PREVIEW_TEXT)}
        />
      </Sheet>
    </>
  );
}
