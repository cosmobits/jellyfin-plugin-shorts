import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { locatePreviewTime, resumeSegments, type Preview } from '../core/preview';
import type { ShortsHost } from '../host/types';
import { PreparedMedia } from '../playback/PreparedMedia';

import type { Quality, SessionQuality } from '../core/quality';

function bufferedAhead(element: HTMLVideoElement) {
  const { buffered, currentTime } = element;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime && buffered.end(i) >= currentTime) return buffered.end(i) - currentTime;
  }
  return 0;
}

export interface PlayerHandle { seek(seconds: number): void }

interface PlayerProps {
  preview: Preview;
  host: ShortsHost;
  quality: Quality;
  estimate: SessionQuality;
  muted: boolean;
  volume?: number;
  paused: boolean;
  preloadNext?: boolean;
  segments?: boolean;
  onComplete(): void;
  onProgress(value: number): void;
  onNeedsPlay(): void;
}

export const Player = forwardRef<PlayerHandle, PlayerProps>(function Player(props, handle) {
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const cover = useRef<HTMLImageElement>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const latest = useRef(props);
  latest.current = props;
  const absoluteTime = useRef(props.preview.excerpts[0].start);
  const previousMode = useRef(props.segments !== false);
  const playing = useRef<HTMLVideoElement | null>(null);
  const seekTo = useRef<(segment: number, start: number) => void>(null);

  const reloadQuality = useRef<() => void>(null);
  const previousQuality = useRef(props.quality);

  useImperativeHandle(handle, () => ({
    seek(seconds) {
      if (props.segments === false) {
        seekTo.current?.(0, seconds);
      } else {
        const { segment, within } = locatePreviewTime(props.preview, seconds);
        seekTo.current?.(segment, props.preview.excerpts[segment].start + within);
      }
    }
  }), [props.preview, props.segments]);

  const syncPlayback = useCallback(() => {
    const element = playing.current;
    if (!element) return;
    const { muted, volume, paused } = latest.current;
    element.muted = muted;
    element.volume = volume ?? 1;
    if (paused) {
      element.pause();
    } else {
      void element.play().catch(error => {
        if (playing.current === element && !latest.current.paused && error?.name !== 'AbortError') {
          setStatus('Tap Play to start');
          latest.current.onNeedsPlay();
        }
      });
    }
  }, []);

  useEffect(() => {
    const { preview, host } = props;
    const elements = [first.current!, second.current!];
    const artwork = cover.current;
    const total = preview.excerpts.reduce((sum, excerpt) => sum + excerpt.duration, 0);
    let frame = 0;
    let indicator: ReturnType<typeof setTimeout>;
    let pending: PreparedMedia | undefined;
    let current: PreparedMedia | undefined;
    let prepared: PreparedMedia | undefined;
    let segment = 0;
    let slot = 0;
    let transitioning = false;

    let requestedStart = preview.excerpts[0].start;
    let lastSample = requestedStart;
    let stalled = false;
    const streamQuality = () => latest.current.estimate.request(latest.current.quality);
    const dropPreload = () => {
      prepared?.dispose();
      prepared = undefined;
    };

    const showSlot = (visible: number) => {
      elements.forEach((element, index) => {
        element.style.visibility = index === visible ? 'visible' : 'hidden';
        element.setAttribute('aria-hidden', String(index !== visible));
      });
    };
    const showWaiting = () => {
      clearTimeout(indicator);
      indicator = setTimeout(() => setStatus('Buffering…'), 350);
    };
    const clearWaiting = () => {
      clearTimeout(indicator);
      setStatus('');
    };
    const onWaiting = (event: Event) => {
      if (event.currentTarget !== playing.current || latest.current.paused) return;
      showWaiting();
      if (!stalled && latest.current.quality === 'auto') latest.current.estimate.stalled();
      stalled = true;
      dropPreload();
    };
    const onPlaying = (event: Event) => {
      if (event.currentTarget === playing.current) {
        stalled = false;
        clearWaiting();
      }
    };

    const loadAt = async (nextSegment: number, start: number, usePreload = false) => {
      segment = nextSegment;
      requestedStart = start;
      pending?.dispose();
      const preload = usePreload ? prepared : undefined;
      if (!usePreload) prepared?.dispose();
      prepared = undefined;
      transitioning = true;
      playing.current = null;
      current?.element.pause();
      setError('');
      showWaiting();

      // Keep the last frame on screen while the other element seeks and buffers.
      const nextSlot = 1 - slot;
      const prepare = () => new PreparedMedia(elements[nextSlot], host, preview.video, start, streamQuality());
      let next = preload ?? prepare();
      pending = next;
      try {
        try {
          await next.ready;
        } catch (error) {
          if (!preload) throw error;
          if (pending !== preload) return;
          preload.dispose();
          next = pending = prepare();
          await next.ready;
        }
        if (pending !== next) return;
        showSlot(nextSlot);
        if (artwork) artwork.style.visibility = 'hidden';
        current?.dispose();
        current = next;
        pending = undefined;
        slot = nextSlot;
        stalled = false;
        lastSample = next.element.currentTime;
        absoluteTime.current = next.element.currentTime;
        playing.current = next.element;
        transitioning = false;
        clearWaiting();
        syncPlayback();
      } catch {
        if (pending !== next) return;
        next.dispose();
        pending = undefined;
        clearWaiting();
        setError('Unable to play this moment. Try seeking or skip this video.');
      }
    };

    const finish = () => {
      transitioning = true;
      playing.current = null;
      current?.element.pause();
      latest.current.onComplete();
    };
    const tick = () => {
      const segments = latest.current.segments !== false;
      const canPreload = segments && latest.current.preloadNext !== false;
      if (!canPreload && prepared) {
        prepared.dispose();
        prepared = undefined;
      }
      if (current && !transitioning && !current.element.seeking) {
        const { currentTime, ended } = current.element;
        absoluteTime.current = currentTime;
        const buffer = bufferedAhead(current.element);
        const advanced = currentTime - lastSample;
        if (latest.current.quality === 'auto' && !latest.current.paused && advanced > 0 && advanced < 1 && buffer >= 2) {
          latest.current.estimate.played(advanced);
        }
        lastSample = currentTime;
        if (segments) {
          const elapsed = Math.max(0, currentTime - preview.excerpts[segment].start);
          const previous = preview.excerpts.slice(0, segment).reduce((sum, excerpt) => sum + excerpt.duration, 0);
          latest.current.onProgress(Math.min(1, (previous + elapsed) / total));
          const next = preview.excerpts[segment + 1];
          if (elapsed >= preview.excerpts[segment].duration - .04 || ended) {
            if (next) void loadAt(segment + 1, next.start, true);
            else finish();
          } else if (next && canPreload && !prepared && !stalled && !latest.current.paused && buffer >= Math.min(3, preview.excerpts[segment].duration - elapsed)) {
            prepared = new PreparedMedia(elements[1 - slot], host, preview.video, next.start, streamQuality());
            // Retry a speculative failure if playback reaches the next moment.
            void prepared.ready.catch(() => {});
          }
        } else {
          latest.current.onProgress(Math.min(1, currentTime / preview.video.duration));
          if (ended || currentTime >= preview.video.duration - .04) finish();
        }
      }
      frame = requestAnimationFrame(tick);
    };

    reloadQuality.current = () => void loadAt(segment, playing.current?.currentTime ?? requestedStart);
    seekTo.current = loadAt;
    for (const element of elements) {
      element.addEventListener('waiting', onWaiting);
      element.addEventListener('playing', onPlaying);
    }
    if (artwork) artwork.style.visibility = 'visible';
    void loadAt(0, preview.excerpts[0].start);
    frame = requestAnimationFrame(tick);
    return () => {
      reloadQuality.current = null;
      seekTo.current = null;
      playing.current = null;
      clearTimeout(indicator);
      cancelAnimationFrame(frame);
      for (const element of elements) {
        element.removeEventListener('waiting', onWaiting);
        element.removeEventListener('playing', onPlaying);
      }
      showSlot(-1);
      current?.dispose();
      prepared?.dispose();
      pending?.dispose();
      pending = undefined;
    };
  }, [props.preview, props.host, syncPlayback]);

  useEffect(() => {
    const enabled = props.segments !== false;
    if (enabled && !previousMode.current) {
      const { segment, within } = resumeSegments(props.preview, absoluteTime.current);
      seekTo.current?.(segment, props.preview.excerpts[segment].start + within);
    }
    previousMode.current = enabled;
  }, [props.preview, props.segments]);

  useEffect(() => {
    if (props.quality !== previousQuality.current) reloadQuality.current?.();
    previousQuality.current = props.quality;
  }, [props.quality]);

  useEffect(syncPlayback, [syncPlayback, props.paused, props.muted, props.volume]);

  const artwork = props.host.artwork?.(props.preview.video);
  return <>
    {artwork && <img ref={cover} src={artwork} alt=""
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}/>}
    {[first, second].map((ref, index) => <video key={index} ref={ref} playsInline
      preload="auto" aria-label={props.preview.video.name} aria-hidden="true"
      style={{ position: 'absolute', inset: 0, visibility: 'hidden' }}/>) }
    {status && !error && <div className="shorts-status" role="status">{status}</div>}
    {error && <div className="shorts-status shorts-error" role="alert">{error}</div>}
  </>;
});
