import { afterEach, expect, it, vi } from 'vitest';
import { PlaybackWakeLock } from '../src/playback/PlaybackWakeLock';

function setup() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const sentinel = { released: false, release: vi.fn(async () => {}) };
  const request = vi.fn(async () => sentinel);
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const visibility = (state: 'visible' | 'hidden') => {
    page.visibilityState = state;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  return { playback: new PlaybackWakeLock(), request, sentinel, visibility };
}

afterEach(() => vi.unstubAllGlobals());

it('shares a screen lock across playing events and restores it only for visible playback', async () => {
  const { playback, request, sentinel, visibility } = setup();
  playback.setPlaying(true);
  playback.setPlaying(true);
  expect(request).toHaveBeenCalledWith('screen');
  await Promise.resolve();
  playback.setPlaying(true);
  expect(request).toHaveBeenCalledTimes(1);
  visibility('hidden');
  expect(sentinel.release).toHaveBeenCalledTimes(1);
  visibility('visible');
  expect(request).toHaveBeenCalledTimes(2);
  await Promise.resolve();
  playback.setPlaying(false);
  expect(sentinel.release).toHaveBeenCalledTimes(2);
  visibility('hidden');
  visibility('visible');
  expect(request).toHaveBeenCalledTimes(2);
});

it('releases a late grant without disturbing the resumed session', async () => {
  const { playback, request, sentinel } = setup();
  const stale = { released: false, release: vi.fn(async () => {}) };
  let grant!: (lock: typeof stale) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
  playback.setPlaying(true);
  playback.setPlaying(false);
  playback.setPlaying(true);
  grant(stale);
  await Promise.resolve();
  expect(stale.release).toHaveBeenCalledOnce();
  expect(sentinel.release).not.toHaveBeenCalled();
  playback.setPlaying(false);
  expect(sentinel.release).toHaveBeenCalledOnce();
});

it('can request again after denial or system release', async () => {
  const { playback, request, sentinel } = setup();
  request.mockRejectedValueOnce(new Error('Denied'));
  playback.setPlaying(true);
  await Promise.resolve();
  playback.setPlaying(true);
  expect(request).toHaveBeenCalledTimes(2);
  await Promise.resolve();
  sentinel.released = true;
  playback.setPlaying(true);
  expect(request).toHaveBeenCalledTimes(3);
  playback.setPlaying(false);
});

it('continues playback when the wake lock API is unavailable', () => {
  const { playback, visibility } = setup();
  vi.stubGlobal('navigator', {});
  playback.setPlaying(true);
  visibility('hidden');
  visibility('visible');
  playback.setPlaying(false);
});
