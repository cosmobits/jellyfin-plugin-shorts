import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VideoHold } from '../src/ui/VideoHold';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it.each([0.39, 0.61])('plays at double speed from zone %s after one second and resets on release', zone => {
  const press = new VideoHold();
  const speed = vi.fn();
  press.start(zone, speed);
  vi.advanceTimersByTime(999);
  expect(press.active).toBe(false);
  expect(speed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(press.active).toBe(true);
  expect(speed.mock.calls).toEqual([[true]]);
  vi.advanceTimersByTime(1000);
  expect(speed).toHaveBeenCalledTimes(1);
  press.stop();
  press.stop();
  vi.advanceTimersByTime(2000);
  expect(speed.mock.calls).toEqual([[true], [false]]);
});

it.each([0.4, 0.5, 0.6])('consumes a center hold at %s without changing speed', zone => {
  const press = new VideoHold();
  const speed = vi.fn();
  press.start(zone, speed);
  vi.advanceTimersByTime(2000);
  expect(press.active).toBe(true);
  expect(speed).not.toHaveBeenCalled();
  press.stop();
});

it('cancels a pending hold for a short tap or swipe', () => {
  const press = new VideoHold();
  const speed = vi.fn();
  press.start(0.9, speed);
  vi.advanceTimersByTime(999);
  press.stop();
  vi.advanceTimersByTime(2000);
  expect(press.active).toBe(false);
  expect(speed).not.toHaveBeenCalled();
});
