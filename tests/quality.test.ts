import { expect, it } from 'vitest';
import { SessionQuality } from '../src/core/quality';

it('ramps up on healthy playback and backs off on stalls while keeping manual caps fixed', () => {
  const quality = new SessionQuality();
  expect(quality.request('auto').bitrate).toBe(3_000_000);
  quality.played(14);
  expect(quality.request('auto').bitrate).toBe(3_000_000);
  quality.played(1);
  expect(quality.request('auto').bitrate).toBe(6_000_000);
  quality.stalled();
  quality.stalled();
  quality.stalled();
  expect(quality.request('auto').bitrate).toBe(1_500_000);
  expect(quality.request('saver')).toEqual({bitrate:3_000_000, adaptive:false});
});
