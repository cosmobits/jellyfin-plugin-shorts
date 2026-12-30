/** Keeps a visible playback session awake across changes of video element. */
export class PlaybackWakeLock {
  private playing = false;
  private lock?: WakeLockSentinel;
  private pending?: Promise<WakeLockSentinel>;

  setPlaying(playing: boolean) {
    if (playing !== this.playing) {
      this.playing = playing;
      if (playing) document.addEventListener('visibilitychange', this.sync);
      else document.removeEventListener('visibilitychange', this.sync);
    }
    void this.sync();
  }

  private sync = async () => {
    if (!this.playing || document.visibilityState !== 'visible') {
      this.pending = undefined;
      void this.lock?.release().catch(() => {});
      this.lock = undefined;
      return;
    }
    if (!navigator.wakeLock || this.pending || (this.lock && !this.lock.released)) return;

    const request = navigator.wakeLock.request('screen');
    this.pending = request;
    try {
      const lock = await request;
      // A request can finish after pause, backgrounding, or a new session.
      if (this.pending === request) this.lock = lock;
      else await lock.release();
    } catch {
      // The browser may deny a lock, for example in low power mode.
    } finally {
      if (this.pending === request) this.pending = undefined;
    }
  };
}
