// Settings and progress, kept in this browser only.
import { SAFES } from './game.js';

const KEY = 'safecracker';

function read(storage) {
  try {
    return JSON.parse(storage.getItem(KEY)) ?? {};
  } catch {
    return {}; // blocked or damaged storage: carry on with the defaults
  }
}

function write(storage, data) {
  try {
    storage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private windows can refuse to save. The game still works.
  }
}

export class Save {
  constructor(storage, defaults = {}) {
    this.storage = storage;
    const saved = read(storage);
    this.settings = { volume: 0.8, muted: false, calm: false, practice: false, ...defaults, ...saved.settings };
    this.unlocked = Math.min(SAFES, Math.max(1, Math.floor(saved.unlocked) || 1));
    this.best = { ...saved.best }; // safe number -> seconds
  }

  save() {
    write(this.storage, { settings: this.settings, unlocked: this.unlocked, best: this.best });
  }

  set(name, value) {
    this.settings[name] = value;
    this.save();
  }

  /** Records a win. Returns true for a new best time. Practice wins unlock safes but set no times. */
  win(level, seconds, practice = false) {
    this.unlocked = Math.min(SAFES, Math.max(this.unlocked, level + 1));
    const isBest = !practice && !(this.best[level] <= seconds);
    if (isBest) this.best[level] = seconds;
    this.save();
    return isBest;
  }

  /** Sum of best times, or null until every safe has one. */
  get totalBest() {
    const times = Array.from({ length: SAFES }, (_, i) => this.best[i + 1]);
    return times.every((t) => t > 0) ? times.reduce((a, b) => a + b, 0) : null;
  }

  erase() {
    this.unlocked = 1;
    this.best = {};
    this.save();
  }
}
