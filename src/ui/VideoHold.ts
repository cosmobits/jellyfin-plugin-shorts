/** A stationary press takes ownership of the tap after one full second. */
export class VideoHold {
  private timer?: ReturnType<typeof setTimeout>;
  active = false;

  start(fraction: number, seek: (direction: -1 | 1) => void) {
    this.stop();
    const direction = fraction < 0.4 ? -1 : fraction > 0.6 ? 1 : 0;
    const tick = () => {
      this.active = true;
      if (direction) {
        this.timer = setTimeout(tick, 1000);
        seek(direction);
      }
    };
    this.timer = setTimeout(tick, 1000);
  }

  stop() {
    clearTimeout(this.timer);
    this.active = false;
  }
}
