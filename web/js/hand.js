// Turns raw MediaPipe hand landmarks into "how far away is the hand, and is it a fist?"
// No browser APIs in here, so it can be unit tested with Node.

const FINGERS = [[5, 8], [9, 12], [13, 16], [17, 20]]; // [knuckle, tip]

export const CALIBRATION_CM = 40;
const MIN_CALIBRATION_FRAMES = 12; // a slow first frame must not finish calibration by itself
const FIST_BELOW = 1.3; // finger openness that counts as a fist
const OPEN_ABOVE = 1.55; // finger openness that counts as an open hand

/**
 * Palm size in image pixels: across the knuckles, and from wrist to middle knuckle.
 * Fingers are left out because they move.
 */
export function palmSize(image, imageWidth, imageHeight) {
  const pixels = (a, b) =>
    Math.hypot((image[a].x - image[b].x) * imageWidth, (image[a].y - image[b].y) * imageHeight);
  return { width: pixels(5, 17), length: pixels(0, 9) };
}

/**
 * Things look smaller in proportion to their distance, so distance = scale / size.
 *
 * Tilting a hand also makes it look smaller, but only in one direction: turning it sideways
 * shrinks the width, tipping it forwards shrinks the length. Tilt never makes either look
 * bigger, so whichever says "closer" is the less distorted one.
 */
export function distanceFrom(scale, palm) {
  return Math.min(scale.width / palm.width, scale.length / palm.length);
}

/** About 1.9 for a flat open hand, about 1 for a fist. */
export function openness(world) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const ratios = FINGERS.map(([knuckle, tip]) => dist(world[tip], world[0]) / dist(world[knuckle], world[0]));
  return ratios.reduce((sum, r) => sum + r, 0) / ratios.length;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** One Euro filter: smooth when the hand is still, responsive when it moves. */
export class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.06) {
    Object.assign(this, { minCutoff, beta });
    this.reset();
  }

  reset() {
    this.value = null;
    this.slope = 0;
  }

  next(raw, dt) {
    if (this.value === null) return (this.value = raw);
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.slope += alpha(1) * ((raw - this.value) / dt - this.slope);
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.slope)) * (raw - this.value);
    return this.value;
  }
}

/** Collects a steady open palm at a known distance. */
export class Calibrator {
  constructor(seconds = 2.5, maxSpread = 0.12) {
    Object.assign(this, { seconds, maxSpread, samples: [] });
  }

  /** hand: { width, length, open } or null. Returns progress 0..1. Moving or closing the hand restarts it. */
  add(hand, t) {
    if (!hand || hand.open < OPEN_ABOVE) {
      this.samples = [];
      return 0;
    }
    this.samples.push({ ...hand, t });
    if (this.spread('width') > this.maxSpread || this.spread('length') > this.maxSpread) {
      this.samples = [{ ...hand, t }];
    }
    return Math.min(1, (t - this.samples[0].t) / this.seconds, this.samples.length / MIN_CALIBRATION_FRAMES);
  }

  spread(side) {
    const values = this.samples.map((s) => s[side]);
    return (Math.max(...values) - Math.min(...values)) / median(values);
  }

  /** What distanceFrom() needs for this hand and camera. */
  get scale() {
    return scaleFrom(this.samples);
  }
}

export function scaleFrom(samples) {
  return {
    width: CALIBRATION_CM * median(samples.map((s) => s.width)),
    length: CALIBRATION_CM * median(samples.map((s) => s.length)),
  };
}

/** Follows one hand over time. Call read() once per camera frame. */
export class HandReader {
  constructor(scale) {
    this.scale = scale;
    this.filter = new OneEuro();
    this.reset();
  }

  reset() {
    this.filter.reset();
    this.history = [];
    this.fist = false;
    this.lastTime = null;
    this.settleUntil = 0;
  }

  /**
   * hand: { width, length, open } or null. t: seconds.
   * Returns { present, distance, speed, fist, grabbed }, where grabbed is the distance at
   * the moment a fist was made (null on every other frame).
   */
  read(hand, t) {
    if (!hand) {
      // Ignore a dropped frame or two; forget the hand after that.
      if (this.lastTime !== null && t - this.lastTime > 0.3) this.reset();
      return { present: false, distance: null, speed: 0, fist: this.fist, grabbed: null };
    }

    const isNew = this.lastTime === null;
    const dt = isNew ? 1 / 30 : Math.max(t - this.lastTime, 0.001);
    this.lastTime = t;
    if (isNew) {
      this.settleUntil = t + 0.4;
      this.fist = hand.open < FIST_BELOW; // arriving as a fist is not a grab
    }

    let grabbed = null;
    if (!this.fist && hand.open < FIST_BELOW) {
      this.fist = true;
      grabbed = this.distanceBeforeFist(t);
    } else if (this.fist && hand.open > OPEN_ABOVE) {
      this.fist = false;
      this.filter.reset();
      this.history = [];
      this.settleUntil = t + 0.4;
    }

    // Closing the fingers disturbs the palm estimate, so the dial holds still meanwhile.
    if (!this.fist && hand.open > OPEN_ABOVE - 0.1) {
      const distance = this.filter.next(distanceFrom(this.scale, hand), dt);
      this.history.push({ t, distance });
      this.history = this.history.filter((h) => t - h.t < 1);
    }

    const latest = this.history.at(-1);
    return {
      present: true,
      distance: latest ? latest.distance : null,
      speed: t > this.settleUntil && !this.fist ? this.speed(t) : 0,
      fist: this.fist,
      grabbed,
    };
  }

  /** People drift while making a fist, so use where the hand was just before. */
  distanceBeforeFist(t) {
    const before = this.history.filter((h) => t - h.t > 0.12 && t - h.t < 0.5);
    const samples = before.length ? before : this.history.slice(-1);
    return samples.length ? median(samples.map((h) => h.distance)) : null;
  }

  speed(t) {
    // Compare with about 0.15 s ago, or simply the previous frame on slow computers.
    const last = this.history.at(-1);
    const earlier = this.history.findLast((h) => t - h.t >= 0.14);
    if (!earlier || t - earlier.t > 0.35) return 0;
    return Math.abs(last.distance - earlier.distance) / (last.t - earlier.t);
  }
}
