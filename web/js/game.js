// The rules of Safecracker. No browser APIs in here, so it can be unit tested with Node.

export const SAFES = 5; // the last one is the finale
export const NEAR_CM = 28;
export const FAR_CM = 62;
export const MAX_SPEED = 60; // cm per second before the alarm notices
const EDGE = 3; // keep numbers away from the ends of the range
const MIN_GAP = 7; // consecutive numbers must need a real move
const SLACK = 0.8; // extra cm allowed once on the spot, so a slight wobble is forgiven
const WRONG_GUESS = 0.38;
const JERK = 0.12;
const CALM_PER_SECOND = 0.01;

/** How close a guess must be, in cm. Shrinks with each safe. */
export const toleranceFor = (level) => Math.max(1.4, 3 - (level - 1) * 0.4);

export function makeCombination(random = Math.random, length = 3) {
  const low = NEAR_CM + EDGE;
  const high = FAR_CM - EDGE;
  const numbers = [];
  while (numbers.length < length) {
    const n = low + random() * (high - low);
    if (!numbers.length || Math.abs(n - numbers.at(-1)) >= MIN_GAP) numbers.push(n);
  }
  return numbers;
}

/** 0 at the far end of the dial, 1 at the near end. */
export const dialPosition = (cm) => Math.min(1, Math.max(0, (FAR_CM - cm) / (FAR_CM - NEAR_CM)));

export class Game {
  constructor(level = 1, { practice = false, combination = makeCombination() } = {}) {
    this.practice = practice; // no alarm
    this.level = level;
    this.combination = combination;
    this.tolerance = toleranceFor(level);
    this.misses = [];
    this.alarm = 0;
    this.time = 0;
    this.jerkCooldown = 0;
    this.onSpot = false;
    this.status = 'playing'; // 'playing' | 'open' | 'busted'
  }

  get step() {
    return this.misses.length;
  }

  /** Updates onSpot. Returns true at the moment the hand reaches the secret spot. */
  feel(cm) {
    const was = this.onSpot;
    const reach = this.tolerance + (was ? SLACK : 0);
    this.onSpot =
      cm !== null && this.status === 'playing' && Math.abs(cm - this.combination[this.step]) <= reach;
    return this.onSpot && !was;
  }

  /** Advance the clock. Returns 'jerk', 'busted' or null. */
  tick(dt, speed = 0) {
    if (this.status !== 'playing') return null;
    this.time += dt;
    this.jerkCooldown = Math.max(0, this.jerkCooldown - dt);
    this.alarm = Math.max(0, this.alarm - CALM_PER_SECOND * dt);
    if (speed > MAX_SPEED && this.jerkCooldown === 0) {
      this.jerkCooldown = 0.8;
      return this.raiseAlarm(JERK) ? 'busted' : 'jerk';
    }
    return null;
  }

  /** Try to lock in a number. Returns 'locked', 'open', 'wrong', 'busted' or null. */
  guess(cm) {
    if (cm === null || this.status !== 'playing') return null;
    const miss = Math.abs(cm - this.combination[this.step]);
    if (miss > this.tolerance + SLACK) return this.raiseAlarm(WRONG_GUESS) ? 'busted' : 'wrong';
    this.misses.push(miss);
    this.onSpot = false;
    if (this.step < this.combination.length) return 'locked';
    this.status = 'open';
    return 'open';
  }

  raiseAlarm(amount) {
    if (this.practice) return false;
    this.alarm = Math.min(1, this.alarm + amount);
    if (this.alarm < 1) return false;
    this.status = 'busted';
    return true;
  }

  get averageMiss() {
    return this.misses.length ? this.misses.reduce((a, b) => a + b, 0) / this.misses.length : null;
  }
}

export const formatTime = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
