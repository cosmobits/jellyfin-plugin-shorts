import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VideoHold } from '../src/ui/VideoHold';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it.each([[0.39, -1], [0.61, 1]])('seeks from zone %s only after a full second, then repeats until release', (zone, direction) => {
  const press = new VideoHold();
  const seek = vi.fn();
  press.start(zone, seek);
  vi.advanceTimersByTime(999);
  expect(press.active).toBe(false);
  expect(seek).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(press.active).toBe(true);
  expect(seek.mock.calls).toEqual([[direction]]);
  vi.advanceTimersByTime(1000);
  press.stop();
  vi.advanceTimersByTime(2000);
  expect(seek.mock.calls).toEqual([[direction], [direction]]);
});

it.each([0.4, 0.5, 0.6])('consumes a center hold at %s without seeking', zone => {
  const press = new VideoHold();
  const seek = vi.fn();
  press.start(zone, seek);
  vi.advanceTimersByTime(2000);
  expect(press.active).toBe(true);
  expect(seek).not.toHaveBeenCalled();
  press.stop();
});

it('cancels a pending hold for a short tap or swipe', () => {
  const press = new VideoHold();
  const seek = vi.fn();
  press.start(0.9, seek);
  vi.advanceTimersByTime(999);
  press.stop();
  vi.advanceTimersByTime(2000);
  expect(press.active).toBe(false);
  expect(seek).not.toHaveBeenCalled();
});
