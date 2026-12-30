/** A stationary press takes ownership of the tap after one full second. */
export class VideoHold {
  private timer?: ReturnType<typeof setTimeout>;
  private resetSpeed?: () => void;
  active = false;

  start(fraction: number, setFastPlayback: (active: boolean) => void) {
    this.stop();
    this.timer = setTimeout(() => {
      this.active = true;
      if (fraction < 0.4 || fraction > 0.6) {
        this.resetSpeed = () => setFastPlayback(false);
        setFastPlayback(true);
      }
    }, 1000);
  }

  stop() {
    clearTimeout(this.timer);
    this.resetSpeed?.();
    this.resetSpeed = undefined;
    this.active = false;
  }
}
