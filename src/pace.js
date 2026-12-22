/** Frame time, in ms, above which the picture is too slow (about 43 fps). */
const TOO_SLOW = 23;
/** Frames averaged before deciding anything. */
const WINDOW = 45;
/** Never draw fewer than this many pixels per screen pixel. */
const LOWEST = 0.75;

/**
 * Keeps play smooth on slow machines by drawing fewer pixels when frames take
 * too long. If that does not help, the graphics card was not the problem, so
 * the sharper picture is put back and left alone.
 */
export class Pacer {
  constructor(renderer) {
    this.renderer = renderer;
    this.scale = 1;
    this.locked = false;
    this.before = null;
    this.clear();
    this.apply();
  }

  clear() {
    this.sum = 0;
    this.count = 0;
  }

  get ratio() {
    return Math.min(window.devicePixelRatio || 1, 2) * this.scale;
  }

  apply() {
    this.renderer.setPixelRatio(Math.max(LOWEST, this.ratio));
  }

  /** Report the time since the last frame; pass null for frames not to judge. */
  frame(ms) {
    if (this.locked) return;
    if (ms == null || ms > 250) {
      this.clear();
      return;
    }
    this.sum += ms;
    if (++this.count < WINDOW) return;
    const average = this.sum / this.count;
    this.clear();
    if (this.before && average > this.before.average * 0.92) {
      this.scale = this.before.scale;
      this.locked = true;
      this.apply();
    } else if (average > TOO_SLOW && this.ratio > LOWEST) {
      this.before = { average, scale: this.scale };
      this.scale *= 0.8;
      this.apply();
    } else {
      this.before = null;
    }
  }
}
