import Hls from 'hls.js';
import type { ShortsHost, Stream, StreamQuality } from '../host/types';
import type { Video } from '../core/preview';
/** Owns a single media element and its server session, including cancelled preparation. */
export class PreparedMedia {
  private abort=new AbortController();
  private stream?:Stream;
  private hls?:Hls;
  private listeners:Array<[string,EventListener]>=[];
  private cancelPreparation?: () => void;
  readonly ready:Promise<void>;
  constructor(readonly element:HTMLVideoElement,host:ShortsHost,video:Video,start:number, quality?: StreamQuality) {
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
      const onMediaReady = () => check();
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
        if (supportsFrameCallback) frameRequest = element.requestVideoFrameCallback(onFrame);
        if(stream.hls && !element.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()){
          this.hls=new Hls({startPosition:stream.offset,maxBufferLength:8,maxMaxBufferLength:12});
          this.hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail();});
          this.hls.loadSource(stream.url);this.hls.attachMedia(element);
        }else{element.src=`${stream.url}#t=${stream.offset}`;element.load();}
      }).catch(failed);
    });
  }
  dispose(){
    if(this.abort.signal.aborted)return;
    this.abort.abort();this.cancelPreparation?.();
    for(const [event,callback] of this.listeners)this.element.removeEventListener(event,callback);
    this.element.pause();this.element.muted=true;this.hls?.destroy();
    this.element.removeAttribute('src');this.element.load();
    void this.stream?.dispose().catch(()=>{});
  }
}
