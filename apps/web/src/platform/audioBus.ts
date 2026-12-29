type DuckLevel = 'duck' | 'mute';
type BusListener = (multiplier: number) => void;

/**
 * Reference-counted audio ducking coordinator across all 5 games & shell TTS.
 * - Normal: 1.0
 * - TTS/Anons ducking: 0.20
 * - Buzzer media playback: 0.0 (mute radio while song/video plays)
 */
class AudioBus {
  private holds = new Map<string, DuckLevel>();
  private listeners = new Set<BusListener>();

  getMultiplier(): number {
    let hasMute = false;
    let hasDuck = false;
    for (const lvl of this.holds.values()) {
      if (lvl === 'mute') hasMute = true;
      else if (lvl === 'duck') hasDuck = true;
    }
    if (hasMute) return 0;
    if (hasDuck) return 0.2;
    return 1;
  }

  acquire(key: string, level: DuckLevel = 'duck'): void {
    this.holds.set(key, level);
    this.emit();
  }

  release(key: string): void {
    if (this.holds.delete(key)) {
      this.emit();
    }
  }

  subscribe(fn: BusListener): () => void {
    this.listeners.add(fn);
    fn(this.getMultiplier());
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    const mul = this.getMultiplier();
    for (const fn of this.listeners) {
      try {
        fn(mul);
      } catch {
        // ignore
      }
    }
  }
}

export const audioBus = new AudioBus();
