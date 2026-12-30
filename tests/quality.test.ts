import { expect, it } from 'vitest';
import { caps, formatRate, normalizeQuality, qualityLabels, SessionQuality } from '../src/core/quality';
import { normalizePreviewSettings } from '../src/core/preview';

it('preserves every fixed cap, old settings, and uncapped Original', () => {
  const quality = new SessionQuality({});
  expect(Object.values(caps)).toEqual([40000,20000,15000,12000,10000,8000,6000,4000,3000,2000,1500,1000,750,720,500,420,256,192]);
  for (const [key, rate] of Object.entries(caps)) {
    const mode = normalizeQuality(key);
    expect(quality.request(mode)).toEqual({bitrate: rate * 1000, adaptive:false});
    expect(qualityLabels[mode]).toContain(formatRate(rate * 1000));
  }
  expect(quality.request('original')).toEqual({bitrate:undefined, adaptive:false});
  expect(quality.request('saver')).toEqual({bitrate:3000000,adaptive:false});
  expect(normalizeQuality('constructor')).toBe('auto');
});

it.each([
  [{},1500], [{downlink:0.25},192], [{effectiveType:'2g'},420],
  [{downlink:1.2},720], [{downlink:2},1000], [{downlink:4},2000],
  [{downlink:8},4000], [{downlink:14},8000], [{downlink:25},12000],
  [{downlink:15,saveData:true},720]
] as const)('respects the browser hint %o when a maximum is configured', (connection, kbps) => {
  expect(new SessionQuality(connection).request('auto', {autoMaxKbps:20000}).bitrate).toBe(kbps * 1000);
});

it.each([
  ['auto',8,20000000], ['autoHigh',5,undefined], ['autoSaver',15,1500000]
] as const)('%s raises the cap only after healthy playback and respects the ceiling', (mode, seconds, max) => {
  const quality = new SessionQuality({downlink:2});
  expect(quality.request(mode).adaptive).toBe(true);
  if (mode === 'auto') expect(quality.stalled(mode)).toBe(true);
  expect(quality.request(mode).bitrate).toBe(1000000);
  quality.played(seconds - 1, mode);
  expect(quality.request(mode).bitrate).toBe(1000000);
  quality.played(1, mode);
  expect(quality.request(mode).bitrate).toBe(1500000);
  for (let i=0; i<20; i++) quality.played(seconds,mode);
  expect(quality.request(mode).bitrate).toBe(max);
});

it('falls back quickly, stops at the floor and resets healthy time', () => {
  const quality = new SessionQuality({});
  expect(quality.request('auto')).toEqual({bitrate:undefined,adaptive:true});
  quality.played(7, 'auto');
  for (const kbps of [3000,1500,720,420,192]) {
    expect(quality.stalled('auto')).toBe(true);
    expect(quality.request('auto').bitrate).toBe(kbps*1000);
  }
  expect(quality.stalled('auto')).toBe(false);
  quality.played(1, 'auto');
  expect(quality.request('auto').bitrate).toBe(192000);
});

it('uses observed media throughput with headroom and handles coverage loss', () => {
  const connection = {downlink:20};
  const quality = new SessionQuality(connection);
  quality.request('auto');
  quality.stalled('auto');
  quality.downloaded(2600);
  quality.played(8,'auto');
  expect(quality.request('auto').bitrate).toBe(2000000);
  connection.downlink = .4;
  expect(quality.request('auto').bitrate).toBe(192000);
});

it('validates stored limits and prioritizes the mode ceiling over high minimums', () => {
  const limits = normalizePreviewSettings({autoMinKbps:2000,autoMaxKbps:4000});
  const quality = new SessionQuality({});
  expect(quality.request('auto', limits).bitrate).toBe(2000000);
  expect(quality.stalled('auto', limits)).toBe(false);
  expect(quality.request('autoSaver', limits).bitrate).toBe(1500000);
  expect(quality.request('high',limits).bitrate).toBe(12000000);
  for (let i=0;i<10;i++) quality.played(5,'autoHigh',limits);
  expect(quality.request('autoHigh',limits).bitrate).toBe(4000000);
  expect(normalizePreviewSettings({autoMinKbps:4000,autoMaxKbps:720}).autoMinKbps).toBe(720);
  expect(normalizePreviewSettings({autoMaxKbps:-1}).autoMaxKbps).toBeUndefined();
});

it('drops below the active request even if the estimate rose during a long clip', () => {
  const quality = new SessionQuality({downlink:12});
  quality.request('auto');
  quality.played(8, 'auto');
  expect(quality.stalled('auto', {}, 1500000)).toBe(true);
  expect(quality.request('auto').bitrate).toBe(720000);
  expect(quality.stalled('auto', {}, 192000)).toBe(false);
});

it('tries uncapped adaptive playback on an unknown connection, then remembers a stall', () => {
  const quality = new SessionQuality({});
  expect(quality.request('autoHigh')).toEqual({ bitrate: undefined, adaptive: true });
  quality.played(5, 'autoHigh');
  expect(quality.request('autoHigh').bitrate).toBeUndefined();
  expect(quality.stalled('autoHigh', {}, 4_500_000)).toBe(true);
  expect(quality.request('autoHigh').bitrate).toBe(3_000_000);
});

it('uses connection hints and explicit Auto limits before trying original quality', () => {
  const connection: { downlink?: number } = {};
  const quality = new SessionQuality(connection);
  expect(quality.request('autoHigh').bitrate).toBeUndefined();
  connection.downlink = 4;
  expect(quality.request('autoHigh').bitrate).toBe(2_000_000);
  expect(new SessionQuality({ saveData: true }).request('autoHigh').bitrate).toBe(720_000);
  expect(new SessionQuality({}).request('autoHigh', { autoMaxKbps: 1000 }).bitrate).toBe(1_000_000);
  expect(new SessionQuality({}).request('autoHigh', { autoMinKbps: 2000 }).bitrate).toBe(2_000_000);
});

it('honors manual quality changes and tries original again when Auto is reselected', () => {
  const quality = new SessionQuality({});
  expect(quality.request('auto').bitrate).toBeUndefined();
  quality.stalled('auto');
  expect(quality.request('auto').bitrate).toBe(3_000_000);
  expect(quality.request('original').adaptive).toBe(false);
  expect(quality.request('auto')).toEqual({ bitrate: undefined, adaptive: true });
});

it.each([{}, {downlink:0.4}, {downlink:25}])('keeps default Auto uncapped while playback is smooth (%o)', connection => {
  const quality = new SessionQuality(connection);
  const mode = normalizeQuality(undefined);
  for (let i = 0; i < 4; i++) {
    expect(quality.request(mode)).toEqual({bitrate:undefined, adaptive:true});
    quality.downloaded(700);
    quality.played(10, 'auto');
  }
  expect(quality.stalled('auto', {}, 50_000_000)).toBe(true);
  const fallback = quality.request(mode);
  expect(fallback.bitrate).toBe(connection.downlink === 0.4 ? 192_000 : 3_000_000);
  expect(quality.request(mode)).toEqual(fallback);
});

it('honors a maximum and data saver on the first request but allows original with only a minimum', () => {
  expect(new SessionQuality({}).request('auto', {autoMaxKbps:720}).bitrate).toBe(720_000);
  expect(new SessionQuality({saveData:true}).request('auto').bitrate).toBe(720_000);
  const quality = new SessionQuality({});
  const limits = {autoMinKbps:6000};
  expect(quality.request('auto', limits).bitrate).toBeUndefined();
  expect(quality.stalled('auto', limits, 50_000_000)).toBe(true);
  expect(quality.request('auto', limits).bitrate).toBe(6_000_000);
});
