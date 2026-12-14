"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui/controls";
import { RATE_MAX, RATE_MIN } from "@/lib/stores/app-state";

const PRESETS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function formatRate(rate: number): string {
  return `${Number(rate.toFixed(2))}×`;
}

/** Speed slider. Changes are committed after the slider settles, so speech restarts once, not on every step. */
export function SpeedPanel({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const value = draft ?? rate;

  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (next: number) => {
    clearTimeout(timer.current);
    setDraft(null);
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <span className="text-3xl font-semibold tabular-nums tracking-tight text-ink">{formatRate(value)}</span>
        <span className="text-xs text-ink-3">{value < 0.95 ? "Slower" : value > 1.05 ? "Faster" : "Normal"}</span>
      </div>
      <input
        type="range"
        className="rf-range w-full"
        min={RATE_MIN}
        max={RATE_MAX}
        step={0.05}
        value={value}
        aria-label="Reading speed"
        onChange={(event) => {
          const next = Number(event.target.value);
          setDraft(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => commit(next), 400);
        }}
        onPointerUp={(event) => commit(Number(event.currentTarget.value))}
      />
      <div className="grid grid-cols-6 gap-1.5">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={cx("rf-preset", Math.abs(value - preset) < 0.001 && "is-on")}
            onClick={() => commit(preset)}
          >
            {formatRate(preset)}
          </button>
        ))}
      </div>
    </div>
  );
}
