import { expect, it, vi } from 'vitest';
import { PreparedMedia } from '../src/playback/PreparedMedia';
import type { ShortsHost, Stream } from '../src/host/types';
class Media extends EventTarget {
  muted=false;seeking=false;readyState=0;currentTime=0;src='';
  pause=vi.fn();load=vi.fn();removeAttribute=vi.fn();canPlayType(){return '';}
}

class FrameMedia extends Media {
  private callback?: VideoFrameRequestCallback;
  private frameId = 0;
  requestVideoFrameCallback = (callback: VideoFrameRequestCallback) => {
    this.callback = callback;
    return ++this.frameId;
  };
  cancelVideoFrameCallback = vi.fn(() => { this.callback = undefined; });
  present(mediaTime: number) {
    const callback = this.callback;
    this.callback = undefined;
    callback?.(0, { mediaTime } as VideoFrameCallbackMetadata);
  }
}

function prepareFrameMedia(media: FrameMedia) {
  const stream = { url: 'https://example.test/video', offset: 50, hls: false, dispose: async () => {} };
  const host = { stream: async () => stream } as unknown as ShortsHost;
  return new PreparedMedia(media as unknown as HTMLVideoElement, host, { id: 'v', name: 'Video', duration: 100 }, 50, { adaptive:true,bitrate:1500000 });
}
it('waits for buffered media at the requested timestamp and disposes once',async()=>{
  const media=new Media();const dispose=vi.fn(async()=>{});
  const stream={url:'https://example.test/video',offset:50,hls:false,dispose};
  const prepared=new PreparedMedia(media as unknown as HTMLVideoElement,{stream:async()=>stream} as unknown as ShortsHost,{id:'v',name:'Video',duration:100},50);
  let ready=false;void prepared.ready.then(()=>{ready=true;});
  await Promise.resolve();media.dispatchEvent(new Event('loadedmetadata'));await Promise.resolve();
  expect(ready).toBe(false);expect(media.currentTime).toBe(50);
  media.readyState=3;media.dispatchEvent(new Event('canplay'));await prepared.ready;
  expect(ready).toBe(true);prepared.dispose();prepared.dispose();expect(dispose).toHaveBeenCalledOnce();
});
it('cleans up a stream that arrives after cancellation',async()=>{
  let resolve!:(stream:Stream)=>void;
  const stream=new Promise<Stream>(r=>{resolve=r;});const dispose=vi.fn(async()=>{});
  const prepared=new PreparedMedia(new Media() as unknown as HTMLVideoElement,{stream:()=>stream} as unknown as ShortsHost,{id:'v',name:'Video',duration:100},20);
  const rejected=expect(prepared.ready).rejects.toThrow('cancelled');prepared.dispose();
  resolve({url:'https://example.test/video',offset:20,hls:false,dispose});
  await rejected;await Promise.resolve();expect(dispose).toHaveBeenCalledOnce();
});

it('waits for the sought frame after the browser reports it can play', async () => {
  const media = new FrameMedia();
  const prepared = prepareFrameMedia(media);
  const ready = vi.fn();
  void prepared.ready.then(ready);
  await Promise.resolve();
  media.dispatchEvent(new Event('loadedmetadata'));
  media.readyState = 3;
  media.dispatchEvent(new Event('canplay'));
  media.present(10);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  media.present(50);
  await prepared.ready;
  expect(ready).toHaveBeenCalledOnce();
  prepared.dispose();
});

it('cancels a pending frame callback when a seek is superseded', async () => {
  const media = new FrameMedia();
  const prepared = prepareFrameMedia(media);
  await Promise.resolve();
  const rejected = expect(prepared.ready).rejects.toThrow('cancelled');
  prepared.dispose();
  expect(media.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
  await rejected;
});

it('uses the buffered frame if the browser withholds callbacks for paused video', async () => {
  vi.useFakeTimers();
  try {
    const media = new FrameMedia();
    const prepared = prepareFrameMedia(media);
    await Promise.resolve();
    media.dispatchEvent(new Event('loadedmetadata'));
    media.readyState = 3;
    media.dispatchEvent(new Event('canplay'));
    await vi.advanceTimersByTimeAsync(250);
    await prepared.ready;
    expect(media.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
    prepared.dispose();
  } finally {
    vi.useRealTimers();
  }
});

it('backs off a slow start only after media progress stops and cleans up the retry timer', async () => {
  vi.useFakeTimers();
  try {
    const media = new FrameMedia();
    const prepared = prepareFrameMedia(media);
    const reduce = vi.fn(() => true);
    const ready = prepared.waitForStart(performance.now() + 30000, reduce);
    await vi.advanceTimersByTimeAsync(2500);
    Object.assign(media,{buffered:{length:1,end:()=>1}});
    media.dispatchEvent(new Event('progress'));
    await vi.advanceTimersByTimeAsync(2500);
    expect(reduce).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(await ready).toBe(false);
    prepared.dispose();
    expect(reduce).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('does not reduce a cancelled preparation or wait 15 seconds for a ready stream', async () => {
  vi.useFakeTimers();
  try {
    const media = new FrameMedia();
    const prepared = prepareFrameMedia(media);
    const reduce = vi.fn(() => true);
    const ready = prepared.waitForStart(performance.now() + 30000, reduce);
    await Promise.resolve();
    media.dispatchEvent(new Event('loadedmetadata'));
    media.readyState = 3;
    media.present(50);
    expect(await ready).toBe(true);
    prepared.dispose();
    const cancelled = prepareFrameMedia(new FrameMedia());
    const aborted = cancelled.waitForStart(performance.now() + 30000, reduce);
    cancelled.dispose();
    await expect(aborted).rejects.toThrow('cancelled');
    await vi.advanceTimersByTimeAsync(6000);
    expect(reduce).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});
