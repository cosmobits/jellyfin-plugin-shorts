export const qualityLabels = {
  auto: 'Auto',
  saver: 'Data Saver · 3 Mbps',
  low: '1.5 Mbps',
  medium: '6 Mbps',
  high: '12 Mbps'
} as const;
export type Quality = keyof typeof qualityLabels;

export function normalizeQuality(value: unknown): Quality {
  return typeof value === 'string' && Object.hasOwn(qualityLabels, value) ? value as Quality : 'auto';
}

const rates = [1_500_000, 3_000_000, 6_000_000, 12_000_000];
const manual = { low: rates[0], saver: rates[1], medium: rates[2], high: rates[3] };

// Share the estimate across swipes, but only count healthy, active playback.
export class SessionQuality {
  private level = 1;
  private healthySeconds = 0;

  request(mode: Quality) {
    return { bitrate: mode === 'auto' ? rates[this.level] : manual[mode], adaptive: mode === 'auto' };
  }

  stalled() {
    this.level = Math.max(0, this.level - 1);
    this.healthySeconds = 0;
  }

  played(seconds: number) {
    this.healthySeconds += seconds;
    if (this.healthySeconds >= 15) {
      this.level = Math.min(rates.length - 1, this.level + 1);
      this.healthySeconds = 0;
    }
  }
}
