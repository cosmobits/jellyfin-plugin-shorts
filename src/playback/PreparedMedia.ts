import Hls from 'hls.js';
import type { PlaybackInfo, ShortsHost, Stream, StreamQuality } from '../host/types';
import type { Video } from '../core/preview';
/** Owns a single media element and its server session, including cancelled preparation. */
export class PreparedMedia {
  private abort=new AbortController();
  private stream?:Stream;
  private hls?:Hls;
  private listeners:Array<[string,EventListener]>=[];
  private cancelPreparation?: () => void;
  readonly ready:Promise<void>;
  private lastProgress = performance.now();
  private renditionBitrate?: number;
  onRendition?: () => void;

  get info(): PlaybackInfo {
    return { method: this.stream?.method, sourceBitrate: this.stream?.sourceBitrate, renditionBitrate: this.renditionBitrate };
  }

  // Only monitor foreground preparation. A slow PlaybackInfo response or
  // first server transcode needs time before a lower cap can help.
  async waitForStart(deadline: number, reduce: () => boolean, firstAttempt = true): Promise<boolean> {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (!this.quality?.adaptive) {
      await this.ready;
      return true;
    }
    try {
      const retry = new Promise<boolean>((resolve, reject) => {
        timer = setInterval(() => {
          const now = performance.now();
          if (now >= deadline) return reject(new Error('Startup timed out'));
          const grace = firstAttempt && this.stream?.hls && !this.element.readyState ? 6000 : 3000;
          if (this.stream && now - this.lastProgress >= grace && reduce()) {
            resolve(false);
          }
        }, 500);
      });
      return await Promise.race([this.ready.then(() => true), retry]);
    } finally {
      clearInterval(timer);
    }
  }

  constructor(readonly element:HTMLVideoElement,host:ShortsHost,video:Video,start:number, readonly quality?: StreamQuality, downloaded?: (kbps: number) => void) {
    element.muted=true;
    this.ready=new Promise<void>((resolve,reject)=>{
      let frameRequest: number | undefined;
      let frameTime: number | undefined;
      let frameTimeout: ReturnType<typeof setTimeout> | undefined;
      const supportsFrameCallback = typeof element.requestVideoFrameCallback === 'function';
      const settle = () => {
        clearTimeout(timeout);
        clearTimeout(frameTimeout);
        if (frameRequest !== undefined) element.cancelVideoFrameCallback(frameRequest);
        this.cancelPreparation = undefined;
      };
      const failed = (error: unknown) => {
        if (!this.cancelPreparation) return;
        settle();
        reject(error);
      };
      const fail = () => failed(new Error('Unable to prepare this moment. Try another video.'));
      const timeout = setTimeout(fail, 30000);
      this.cancelPreparation = () => failed(new Error('Preparation cancelled'));

      const check = (useBufferedFrame = false) => {
        if (!this.cancelPreparation || !this.stream || element.seeking || element.readyState < 3) return;
        const { offset } = this.stream;
        if (Math.abs(element.currentTime - offset) > 1) return;
        const targetFrame = frameTime !== undefined && Math.abs(frameTime - offset) <= 1;
        if (supportsFrameCallback && !targetFrame && !useBufferedFrame) {
          // Some browsers withhold frame callbacks for hidden or paused videos.
          frameTimeout ??= setTimeout(() => {
            frameTimeout = undefined;
            check(true);
          }, 250);
          return;
        }
        settle();
        resolve();
      };
      let bufferedEnd = 0;
      const onMediaReady = () => {
        const ranges = element.buffered;
        const end = ranges?.length ? ranges.end(ranges.length - 1) : 0;
        if (end > bufferedEnd) {
          this.lastProgress = performance.now();
          bufferedEnd = end;
        }
        check();
      };
      const onFrame: VideoFrameRequestCallback = (_, { mediaTime }) => {
        frameRequest = undefined;
        frameTime = mediaTime;
        check();
        if (this.cancelPreparation) frameRequest = element.requestVideoFrameCallback(onFrame);
      };
      const loaded=()=>{if(this.stream){try{element.currentTime=this.stream.offset;}catch{fail();}check();}};
      for(const [event,callback] of [['loadedmetadata',loaded],['seeked',onMediaReady],['canplay',onMediaReady],['progress',onMediaReady],['error',fail]] as const){
        element.addEventListener(event,callback);this.listeners.push([event,callback]);
      }
      void host.stream(video,start,this.abort.signal,quality).then(stream=>{
        if(!this.cancelPreparation){void stream.dispose().catch(()=>{});return;}
        this.stream=stream;
        this.lastProgress = performance.now();
        if (supportsFrameCallback) frameRequest = element.requestVideoFrameCallback(onFrame);
        if(stream.hls && !element.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()){
          this.hls=new Hls({startPosition:stream.offset,maxBufferLength:8,maxMaxBufferLength:12});
          this.hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail();});
          this.hls.on(Hls.Events.FRAG_LOADED, (_, { frag }) => {
            this.lastProgress = performance.now();
            const { loaded, loading } = frag.stats;
            const ms = loading.end - loading.first;
            if (frag.type === 'main' && ms >= 50 && loaded >= 4096) downloaded?.(8 * loaded / ms);
          });
          this.hls.on(Hls.Events.LEVEL_SWITCHED, (_, { level }) => {
            this.renditionBitrate = this.hls?.levels[level]?.bitrate;
            this.onRendition?.();
          });
          this.hls.loadSource(stream.url);this.hls.attachMedia(element);
        }else{element.src=`${stream.url}#t=${stream.offset}`;element.load();}
      }).catch(failed);
    });
  }
  dispose(){
    if(this.abort.signal.aborted)return;
    this.onRendition = undefined;
    this.abort.abort();this.cancelPreparation?.();
    for(const [event,callback] of this.listeners)this.element.removeEventListener(event,callback);
    this.element.pause();this.element.muted=true;this.hls?.destroy();
    this.element.removeAttribute('src');this.element.load();
    void this.stream?.dispose().catch(()=>{});
  }
}
