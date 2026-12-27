// Screens, input and the frame loop.
import { Calibrator, HandReader } from './hand.js';
import { FAR_CM, Game, MAX_SPEED, NEAR_CM, SAFES, formatTime } from './game.js';
import { SetupError, Tracker } from './tracker.js';
import { play, setVolume, startAudio } from './audio.js';
import { Save } from './storage.js';
import { $, buildScales, drawDistance, drawFound, replay, say, setMeter, setMood, show } from './view.js';

const body = document.body;
const safe = $('safe');
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
const save = new Save(window.localStorage, { calm: calmMotion.matches });
const tracker = new Tracker($('video'), $('skeleton'), () => toMenu('The camera was disconnected.'));

let input = 'camera'; // or 'mouse'
let calibrator = null;
let reader = null;
let game = new Game();
let distance = null; // cm, or null when no hand is visible
let hintUntil = 0;
let settingsFrom = 'start'; // the screen to return to
const mouse = { target: FAR_CM, value: FAR_CM };

const screen = () => body.dataset.screen;

// ---------- Messages ----------

/** A message that stays for a moment before the standing advice returns. */
function flash(headline, detail, seconds = 1.6) {
  say(headline, detail);
  hintUntil = performance.now() / 1000 + seconds;
}

function sayWhatToDo() {
  const byMouse = input === 'mouse';
  if (distance === null) say('Show your hand', 'Hold an open palm in front of the camera. The clock is stopped.');
  else if (game.onSpot) say(byMouse ? 'Now click the mouse' : 'Now make a fist', 'You are on the spot. Stay at this distance.');
  else say('Find the click', byMouse ? 'Move the mouse slowly left and right.' : 'Move your open hand slowly, closer and farther.');
}

// ---------- Moving between screens ----------

function toMenu(error = '') {
  tracker.stop();
  body.classList.remove('has-camera');
  game = new Game();
  setMood('');
  safe.classList.remove('open');
  drawFound(game);
  drawMenu();
  $('error').textContent = error;
  show('start');
}

function drawMenu() {
  $('level-choice').hidden = save.unlocked === 1;
  $('level-pick').innerHTML = Array.from({ length: save.unlocked }, (_, i) => {
    const best = save.best[i + 1];
    return `<option value="${i + 1}">Safe ${i + 1}${best ? `, best ${formatTime(best)}` : ''}</option>`;
  }).join('');
  $('level-pick').value = save.unlocked;
}

const chosenLevel = () => Number($('level-pick').value) || 1;

function newGame(level) {
  game = new Game(level, { practice: save.settings.practice });
  setMood('');
  safe.classList.remove('open');
  drawFound(game);
  $('playing-level').textContent = `${level} of ${SAFES}`;
  $('alarm-row').hidden = game.practice;
  resume();
}

/** Starts or continues play. Forgets the old hand position so returning is never a "sudden move". */
function resume() {
  reader?.reset();
  distance = null;
  hintUntil = 0;
  drawDistance(null);
  show('play');
}

function pause() {
  if (screen() !== 'play') return;
  setMood('');
  const byMouse = input === 'mouse';
  $('switch').textContent = byMouse ? 'Switch to camera' : 'Switch to mouse';
  $('recalibrate').hidden = byMouse;
  $('paused-text').textContent = byMouse ? 'The clock is stopped.' : 'The clock is stopped. Rest your arm for a moment.';
  show('paused');
}

function calibrate() {
  calibrator = new Calibrator();
  setMeter('calibration', 0);
  setMood('');
  drawDistance(null);
  show('calibrate');
}

async function startCamera(level) {
  startAudio();
  $('error').textContent = '';
  show('loading');
  try {
    if (!(await tracker.start())) return; // cancelled meanwhile
    input = 'camera';
    body.classList.add('has-camera');
    game = new Game(level);
    calibrate();
  } catch (error) {
    if (screen() !== 'loading') return;
    console.error(error);
    toMenu(error instanceof SetupError ? error.message : 'The hand tracker could not load. Check your internet connection and try again.');
  }
}

function startMouse(level) {
  startAudio();
  tracker.stop();
  body.classList.remove('has-camera');
  input = 'mouse';
  newGame(level);
}

function openSettings() {
  pause();
  settingsFrom = screen();
  $('erase').textContent = 'Erase progress';
  show('settings');
}

function closeSettings() {
  if (settingsFrom === 'start') drawMenu();
  show(settingsFrom);
}

// ---------- Playing ----------

function handleGuess(cm) {
  const result = game.guess(cm);
  if (!result) return;
  drawFound(game);
  if (result === 'locked') {
    play('lock');
    flash('Locked in', input === 'mouse' ? 'Now find the next spot.' : 'Open your hand and find the next spot.');
  } else if (result === 'wrong') {
    play('wrong');
    replay(safe, 'shake');
    replay(body, 'alert');
    flash('Not here', game.practice ? 'Wait for the click, then try again.' : 'Every wrong guess raises the alarm.');
  } else {
    finish();
  }
}

function finish() {
  const won = game.status === 'open';
  play(won ? 'open' : 'busted');
  safe.classList.toggle('open', won);
  setMood(won ? 'won' : 'busted');
  $('share').hidden = !won;
  $('share').textContent = 'Copy result';
  if (won) drawWin();
  else {
    $('result-title').textContent = 'You got caught';
    $('result-text').textContent = `The alarm went off with ${game.step} of ${game.combination.length} spots found. Move slower, and wait for the click before you ${input === 'mouse' ? 'press' : 'make a fist'}.`;
    $('next').textContent = 'Try again';
  }
  show('result');
}

function drawWin() {
  const time = formatTime(game.time);
  const miss = `${game.averageMiss.toFixed(1)} cm`;
  const isBest = save.win(game.level, game.time, game.practice);
  $('level').textContent = game.level;
  $('card-time').textContent = time;
  $('card-miss').textContent = `Average miss ${miss}`;
  const timing = game.practice ? 'Practice times are not saved.' : isBest ? 'That is your best time.' : `Your best is ${formatTime(save.best[game.level])}.`;
  if (game.level < SAFES) {
    $('result-title').textContent = 'The safe is open';
    $('result-text').textContent = `You opened it in ${time}. ${timing} The next safe has smaller spots.`;
    $('next').textContent = 'Next safe';
  } else {
    const total = save.totalBest;
    $('result-title').textContent = 'You cracked them all';
    $('result-text').textContent = `That was the last safe, in ${time}. ${timing}${total ? ` Your best times for all ${SAFES} add up to ${formatTime(total)}.` : ''}`;
    $('next').textContent = 'Play again from Safe 1';
  }
}

function next() {
  if (game.status === 'busted') newGame(game.level);
  else newGame(game.level < SAFES ? game.level + 1 : 1);
}

async function share() {
  const how = input === 'mouse' ? '' : ' using only my hand and a webcam';
  let text = `I cracked Safe ${game.level} of ${SAFES} in ${formatTime(game.time)}${how}. Average miss: ${game.averageMiss.toFixed(1)} cm.`;
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) text += ` ${location.href}`;
  try {
    await navigator.clipboard.writeText(text);
    $('share').textContent = 'Copied';
  } catch {
    $('share').textContent = 'Could not copy';
  }
}

// ---------- Every frame ----------

function readCalibration(now) {
  const hand = tracker.poll(now * 1000);
  if (hand === undefined) return;
  const progress = calibrator.add(hand, now);
  setMeter('calibration', progress);
  $('hand-status').textContent = hand ? 'Tracking' : 'No hand';
  if (progress < 1) return;
  reader = new HandReader(calibrator.scale);
  if (game.time > 0) resume(); // recalibrated in the middle of a safe
  else newGame(game.level);
}

/** Returns the hand's speed, and its distance if it has just made a fist. */
function readCamera(now) {
  const hand = tracker.poll(now * 1000);
  if (hand === undefined) return { speed: 0, grabbed: null }; // no new picture yet
  const state = reader.read(hand, now);
  distance = state.distance;
  $('hand-status').textContent = !state.present ? 'No hand' : state.fist ? 'Fist' : 'Open hand';
  return state;
}

function readMouse(dt) {
  // Capped just under the alarm speed: a mouse is much twitchier than an arm.
  const step = MAX_SPEED * 0.9 * dt;
  mouse.value += Math.max(-step, Math.min(step, mouse.target - mouse.value));
  distance = mouse.value;
  return { speed: 0, grabbed: null };
}

let last = performance.now() / 1000;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  const dt = Math.min(now - last, 0.1);
  last = now;
  if (screen() === 'start' && !save.settings.calm) drawDistance(45 + 13 * Math.sin(now * 0.6)); // show what the game does
  if (screen() === 'calibrate') return readCalibration(now);
  if (screen() !== 'play') return;

  const { speed, grabbed } = input === 'camera' ? readCamera(now) : readMouse(dt);
  if (grabbed !== null) handleGuess(grabbed);
  if (game.status !== 'playing') return;

  // The clock only runs while the player can actually play.
  const event = distance === null ? null : game.tick(dt, speed);
  if (event === 'busted') return finish();
  if (event === 'jerk') {
    replay(body, 'alert');
    flash('Too fast', game.practice ? 'Slow moves make the click easier to find.' : 'Sudden moves raise the alarm.');
  }

  if (game.feel(distance)) play('click');
  setMood(game.onSpot ? 'spot' : '');
  drawDistance(distance);
  $('time').textContent = formatTime(game.time);
  setMeter('alarm', game.alarm);
  if (now > hintUntil) sayWhatToDo();
}

// ---------- Settings ----------

function applySettings() {
  const { volume, muted, calm, practice } = save.settings;
  setVolume(muted ? 0 : volume);
  body.classList.toggle('calm', calm);
  $('mute').setAttribute('aria-pressed', muted);
  $('mute').textContent = muted ? 'Sound off' : 'Sound on';
  $('volume').value = volume * 100;
  $('calm').checked = calm;
  $('practice').checked = practice;
}

function change(name, value) {
  save.set(name, value);
  applySettings();
}

const toggleMute = () => change('muted', !save.settings.muted);

$('volume').addEventListener('input', () => {
  save.settings.muted = false;
  change('volume', $('volume').value / 100);
});
$('volume').addEventListener('change', () => {
  startAudio();
  play('click'); // let the player hear the new level
});
$('calm').addEventListener('change', () => change('calm', $('calm').checked));
$('practice').addEventListener('change', () => change('practice', $('practice').checked));
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});
$('erase').addEventListener('click', () => {
  if ($('erase').textContent === 'Erase progress') {
    $('erase').textContent = 'Press again to erase';
    return;
  }
  save.erase();
  $('erase').textContent = 'Progress erased';
});

// ---------- Controls ----------

const onClick = {
  start: () => startCamera(chosenLevel()),
  mouse: () => startMouse(chosenLevel()),
  cancel: () => toMenu(),
  'calibrate-back': () => toMenu(),
  pause,
  resume,
  restart: () => newGame(game.level),
  recalibrate: calibrate,
  switch: () => (input === 'mouse' ? startCamera(game.level) : startMouse(game.level)),
  quit: () => toMenu(),
  settings: () => (screen() === 'settings' ? closeSettings() : openSettings()),
  'settings-back': closeSettings,
  mute: toggleMute,
  next,
  share,
  menu: () => toMenu(),
};
for (const [id, action] of Object.entries(onClick)) $(id).addEventListener('click', () => action());

addEventListener('pointermove', (event) => {
  const { left, width } = $('ruler').getBoundingClientRect(); // the marker follows the mouse
  const at = Math.min(1, Math.max(0, (event.clientX - left) / width));
  mouse.target = FAR_CM - at * (FAR_CM - NEAR_CM);
});
addEventListener('click', (event) => {
  if (input === 'mouse' && screen() === 'play' && !event.target.closest('button')) handleGuess(distance);
});

addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape' || (event.key.toLowerCase() === 'p' && !event.target.closest('select'))) {
    if (screen() === 'play') pause();
    else if (screen() === 'paused') resume();
    else if (screen() === 'settings') closeSettings();
  }
});
addEventListener('keydown', (event) => {
  if (input !== 'mouse' || screen() !== 'play' || event.target.closest('button')) return;
  if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
    event.preventDefault();
    handleGuess(distance);
  }
  const step = { ArrowLeft: 0.5, ArrowRight: -0.5 }[event.key];
  if (step) mouse.target = Math.max(NEAR_CM, Math.min(FAR_CM, mouse.target + step));
});

document.addEventListener('visibilitychange', () => document.hidden && pause());

buildScales();
drawFound(game);
drawDistance(45);
drawMenu();
applySettings();
frame();
