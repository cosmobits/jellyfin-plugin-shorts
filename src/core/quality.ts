import type { StreamQuality } from '../host/types';

// Keep existing preference keys (including the old fixed "saver" choice).
export const caps = {
  mb40: 40000, mb20: 20000, mb15: 15000, high: 12000, mb10: 10000,
  mb8: 8000, medium: 6000, mb4: 4000, saver: 3000, mb2: 2000,
  low: 1500, mb1: 1000, kb750: 750, kb720: 720, kb500: 500,
  kb420: 420, kb256: 256, kb192: 192
} as const;

export const automatic = {
  auto: { label: 'Auto', max: 20000, seconds: 8 },
  autoHigh: { label: 'Auto · High Quality', max: Infinity, seconds: 5 },
  autoSaver: { label: 'Auto · Data Saver', max: 1500, seconds: 15 }
} as const;

export type AutoMode = keyof typeof automatic;
export type Quality = AutoMode | 'original' | keyof typeof caps;
export interface AutoLimits { autoMinKbps?: number; autoMaxKbps?: number }

export function formatRate(bps: number) {
  return bps >= 1_000_000 ? Number((bps / 1_000_000).toFixed(1)) + ' Mbps' : Math.round(bps / 1000) + ' kbps';
}

export const qualityLabels = {
  auto: automatic.auto.label, autoHigh: automatic.autoHigh.label, autoSaver: automatic.autoSaver.label,
  original: 'Original',
  ...Object.fromEntries(Object.entries(caps).map(([key, kbps]) =>
    [key, formatRate(kbps * 1000) + (kbps === 192 ? ' · Ultra Low' : '')]))
} as Record<Quality, string>;

export function isAuto(value: Quality): value is AutoMode {
  return Object.hasOwn(automatic, value);
}

export function normalizeQuality(value: unknown): Quality {
  return typeof value === 'string' && Object.hasOwn(qualityLabels, value) ? value as Quality : 'auto';
}

const rates: number[] = Object.values(caps).reverse();
export function normalizeLimits(value?: AutoLimits): AutoLimits {
  const limits: AutoLimits = {};
  const { autoMinKbps, autoMaxKbps } = value ?? {};
  if (autoMaxKbps && rates.includes(autoMaxKbps)) limits.autoMaxKbps = autoMaxKbps;
  if (autoMinKbps && rates.includes(autoMinKbps)) {
    limits.autoMinKbps = Math.min(autoMinKbps, limits.autoMaxKbps ?? Infinity);
  }
  return limits;
}

interface Connection { downlink?: number; effectiveType?: string; saveData?: boolean }
function connectionHint(): Connection | undefined {
  return (globalThis.navigator as Navigator & { connection?: Connection } | undefined)?.connection;
}

// Browser hints are optional and noisy. Leave headroom for transfer overhead.
function startingRate(connection?: Connection, fallback = 1500) {
  const speed = connection?.downlink;
  if (connection?.effectiveType === 'slow-2g') return 192;
  if (connection?.effectiveType === '2g') return speed != null && speed < .6 ? 192 : 420;
  if (speed != null && Number.isFinite(speed) && speed >= 0) {
    const kbps = speed < .6 ? 192 : speed < 1 ? 420 : speed < 1.5 ? 720 :
      speed < 3 ? 1000 : speed < 6 ? 2000 : speed < 12 ? 4000 : speed < 18 ? 8000 : 12000;
    return connection?.saveData ? Math.min(kbps, 720) : kbps;
  }
  if (connection?.saveData || connection?.effectiveType === '3g') return 720;
  return fallback;
}

// This estimate belongs to the viewer, not an individual moment. Rates here
// are kbps. Convert only at the boundary with Jellyfin's bits/second API.
export class SessionQuality {
  private rate: number;
  private autoStalled = false;
  private healthy = 0;
  private measured?: number;
  private mode?: Quality;
  private hint: number;

  constructor(private readonly connection = connectionHint()) {
    this.hint = this.rate = startingRate(connection);
  }

  private bounds(mode: AutoMode, limits: AutoLimits) {
    const max = Math.min(automatic[mode].max, limits.autoMaxKbps ?? Infinity);
    return { min: Math.min(limits.autoMinKbps ?? 192, max), max };
  }

  private tryOriginal(mode: AutoMode, limits: AutoLimits) {
    return mode === 'auto' && !this.autoStalled && limits.autoMaxKbps === undefined && !this.connection?.saveData;
  }

  request(mode: Quality, limits: AutoLimits = {}): StreamQuality {
    const enteringMode = mode !== this.mode;
    if (enteringMode) {
      this.healthy = 0;
      this.mode = mode;
      this.autoStalled = false;
    }
    if (!isAuto(mode)) {
      return { bitrate: mode === 'original' ? undefined : caps[mode] * 1000, adaptive: false };
    }
    const { min, max } = this.bounds(mode, limits);
    const originalFirst = mode === 'autoHigh' && limits.autoMaxKbps === undefined && limits.autoMinKbps === undefined;
    const hint = startingRate(this.connection, originalFirst ? Infinity : 1500);
    // Try the source on an unknown connection. Carry a learned slowdown
    // across moments and retries instead of probing the original each time.
    if (enteringMode && hint === Infinity && this.measured === undefined && this.rate >= 1500) {
      this.rate = Infinity;
    }
    if (hint < this.hint) {
      this.rate = Math.min(this.rate, hint);
      this.healthy = 0;
      this.measured = undefined;
    }
    this.hint = hint;
    this.rate = Math.max(min, Math.min(this.rate, max));
    return { bitrate: this.tryOriginal(mode, limits) || this.rate === Infinity ? undefined : this.rate * 1000, adaptive: true };
  }

  // Only actual media transfers contribute. Smooth samples so one very fast
  // (possibly cached) segment cannot drive an immediate upgrade.
  downloaded(kbps: number) {
    if (!Number.isFinite(kbps) || kbps <= 0) return;
    this.measured = this.measured ? .65 * this.measured + .35 * kbps : kbps;
  }

  played(seconds: number, mode: AutoMode, limits: AutoLimits = {}) {
    if (this.tryOriginal(mode, limits)) return;
    this.healthy += seconds;
    if (this.healthy < automatic[mode].seconds) return;
    this.healthy = 0;
    const { min, max } = this.bounds(mode, limits);
    const next = rates.find(rate => rate > this.rate) ?? Infinity;
    const budget = this.measured === undefined ? Infinity : this.measured * .8;
    const sustainable = rates.filter(rate => rate <= budget).at(-1) ?? 192;
    const target = next === Infinity && budget >= 60000 ? Infinity : Math.min(next, sustainable);
    this.rate = Math.max(min, Math.min(target, max));
  }

  // On a slow start skip nearby presets instead of restarting for tiny gains.
  stalled(mode: AutoMode, limits: AutoLimits = {}, activeBitrate?: number) {
    const { min } = this.bounds(mode, limits);
    // A preloaded moment can still be playing below the latest estimate.
    const active = activeBitrate ? activeBitrate / 1000 : Infinity;
    const fromOriginal = this.tryOriginal(mode, limits);
    const before = fromOriginal ? active : Math.min(active, this.rate);
    const fallback = before > 3000 ? 3000 : before > 1500 ? 1500 :
      before > 720 ? 720 : before > 420 ? 420 : 192;
    const budget = fromOriginal ? startingRate(this.connection, 3000) : Infinity;
    this.rate = Math.max(min, Math.min(budget, fallback));
    if (mode === 'auto') this.autoStalled = true;
    this.healthy = 0;
    this.measured = undefined;
    return this.rate < (activeBitrate ? active : before);
  }
}
