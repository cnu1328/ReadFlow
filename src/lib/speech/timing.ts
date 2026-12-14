/** ≈150 words per minute at rate 1 (an average word plus its gap ≈ 5.6 units). */
export const DEFAULT_UNITS_PER_SECOND = 14;

/**
 * Learns how fast each voice really speaks, from the measured duration of
 * every finished utterance, so estimated word highlighting stays in sync.
 */
export class TimingModel {
  private readonly speeds = new Map<string, number>();

  unitsPerSecond(voiceKey: string): number {
    return this.speeds.get(voiceKey) ?? DEFAULT_UNITS_PER_SECOND;
  }

  record(voiceKey: string, units: number, seconds: number, rate: number): void {
    if (seconds < 0.8 || units < 16 || rate <= 0) return;
    const measured = units / (seconds * rate);
    if (!Number.isFinite(measured)) return;
    const previous = this.speeds.get(voiceKey);
    const next = previous === undefined ? measured : previous * 0.6 + measured * 0.4;
    this.speeds.set(voiceKey, Math.min(40, Math.max(5, next)));
  }
}
