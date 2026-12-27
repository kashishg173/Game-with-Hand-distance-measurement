// Plays the recorded sounds in ../sounds (sources are credited in the README).
const NAMES = ['click', 'lock', 'wrong', 'open', 'busted'];
const buffers = {};
let ctx;
let output;
let volume = 1;

/** Browsers only allow sound after a click, so call this from a click handler. */
export function startAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    output = ctx.createGain();
    output.gain.value = volume;
    output.connect(ctx.destination);
    for (const name of NAMES) load(name);
  }
  ctx.resume();
}

async function load(name) {
  try {
    const response = await fetch(new URL(`../sounds/${name}.wav`, import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
  } catch (error) {
    console.warn(`Could not load the ${name} sound`, error); // the game is playable without it
  }
}

export function play(name) {
  if (!buffers[name]) return;
  const source = ctx.createBufferSource();
  source.buffer = buffers[name];
  source.connect(output);
  source.start();
}

/** 0 = silent, 1 = full. */
export function setVolume(value) {
  volume = value;
  if (output) output.gain.value = value;
}
