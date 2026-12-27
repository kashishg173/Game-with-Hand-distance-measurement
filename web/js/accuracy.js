// The accuracy test page: hold a hand at ruler-measured distances and compare.
import { CALIBRATION_CM, distanceFrom, median, scaleFrom } from './hand.js';
import { PLAN, summarise, toCsv } from './stats.js';
import { SetupError, Tracker } from './tracker.js';

const KEY = 'safecracker-accuracy';
const SETTLE = 3; // seconds to get into position
const MEASURE = 1.5; // seconds of frames per reading
const MIN_FRAMES = 6;

const $ = (id) => document.getElementById(id);
const tracker = new Tracker($('video'), $('skeleton'), () => stop('The camera was disconnected.'));

let readings = load();
let person = 0;
let step = -1; // -1 = calibrating, otherwise a position in PLAN
let scale = null;
let run = null; // the measurement in progress: { from, samples }

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(readings));
  } catch {
    // Private windows can refuse to save. The page still works until it is closed.
  }
}

const show = (screen) => (document.body.dataset.screen = screen);
const label = ({ cm, turned }) => `${cm} cm${turned ? ', turned' : ''}`;

// ---------- Measuring ----------

function drawStep(problem = '') {
  const calibrating = step < 0;
  const target = calibrating ? { cm: CALIBRATION_CM } : PLAN[step];
  $('progress').textContent = calibrating ? `Person ${person}: calibration` : `Person ${person}: reading ${step + 1} of ${PLAN.length}`;
  $('step').textContent = `Hold your palm at ${target.cm} cm`;
  $('advice').textContent =
    problem ||
    (target.turned
      ? 'This time turn your palm about 30 degrees to one side, like a half-open door.'
      : 'Measure from the camera to the middle of your palm. Then press Space.');
  $('meter').firstElementChild.style.width = '0';
  $('record').disabled = false;
  $('undo').hidden = step < 1;
}

function record() {
  if (document.body.dataset.screen !== 'measure' || run) return;
  run = { from: performance.now() / 1000 + SETTLE, samples: [] };
  $('record').disabled = true;
}

function finishRun() {
  const { samples } = run;
  run = null;
  if (samples.length < MIN_FRAMES) return drawStep('No open palm was visible for long enough. Please try again.');
  if (step < 0) {
    scale = scaleFrom(samples);
  } else {
    const { cm, turned = false } = PLAN[step];
    const game = median(samples.map((s) => distanceFrom(scale, s)));
    const simple = median(samples.map((s) => scale.width / s.width));
    readings.push({ person, cm, turned, game, simple });
    store();
    drawResults();
  }
  step++;
  if (step < PLAN.length) return drawStep();
  stop();
  $('results').scrollIntoView({ behavior: 'smooth' });
}

function frame() {
  requestAnimationFrame(frame);
  if (document.body.dataset.screen !== 'measure') return;
  const now = performance.now() / 1000;
  const hand = tracker.poll(now * 1000);
  if (hand !== undefined) $('hand-status').textContent = hand ? 'Tracking' : 'No hand';
  if (!run) return;
  if (now < run.from) {
    $('advice').textContent = `Hold still. Measuring in ${Math.ceil(run.from - now)}`;
    return;
  }
  $('advice').textContent = 'Measuring. Keep still.';
  if (hand && hand.open > 1.5) run.samples.push(hand);
  $('meter').firstElementChild.style.width = `${Math.min(1, (now - run.from) / MEASURE) * 100}%`;
  const enough = now - run.from > MEASURE && run.samples.length >= MIN_FRAMES;
  if (enough || now - run.from > MEASURE * 4) finishRun();
}

async function start() {
  $('error').textContent = '';
  show('loading');
  try {
    if (!(await tracker.start())) return;
    person = Math.max(0, ...readings.map((r) => r.person)) + 1;
    step = -1;
    run = null;
    show('measure');
    drawStep();
  } catch (error) {
    console.error(error);
    stop(error instanceof SetupError ? error.message : 'The hand tracker could not load. Check your internet connection and try again.');
  }
}

function stop(error = '') {
  tracker.stop();
  run = null;
  $('error').textContent = error;
  show('start');
}

function undo() {
  if (run || step < 1) return;
  readings.pop();
  step--;
  store();
  drawResults();
  drawStep();
}

// ---------- Results ----------

function drawResults() {
  $('results').hidden = readings.length === 0;
  if (!readings.length) return;
  const game = summarise(readings, 'game');
  const simple = summarise(readings, 'simple');
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $('headline').textContent = `Off by ${game.average.toFixed(1)} cm on average`;
  $('summary').textContent =
    `From ${count(game.readings, 'reading', 'readings')} by ${count(game.people, 'person', 'people')}. ` +
    `The worst was ${game.worst.toFixed(1)} cm. The simple method was off by ${simple.average.toFixed(1)} cm on average.`;
  $('table').innerHTML = PLAN.map((target) => {
    const rows = readings.filter((r) => r.cm === target.cm && r.turned === !!target.turned);
    const cell = (method) => summarise(rows, method)?.average.toFixed(1) ?? '';
    return `<tr><th scope="row">${label(target)}</th><td>${rows.length}</td><td>${cell('game')}</td><td>${cell('simple')}</td></tr>`;
  }).join('');
  drawChart();
}

function drawChart() {
  const left = 64;
  const right = 890;
  const top = 34;
  const bottom = 340;
  const largest = Math.max(2, ...readings.flatMap((r) => [Math.abs(r.game - r.cm), Math.abs(r.simple - r.cm)]));
  const unit = [1, 2, 5, 10, 20, 50].find((u) => largest / u <= 4) ?? 100;
  const limit = Math.ceil(largest / unit) * unit;
  const y = (error) => (top + bottom) / 2 - (error / limit) * ((bottom - top) / 2);
  const band = (right - left) / PLAN.length;

  let svg = `<text x="0" y="16">Error in cm (above 0: measured too far)</text>`;
  for (let v = -limit; v <= limit; v += unit) {
    svg += `<line class="${v ? 'grid' : 'zero'}" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/>
      <text x="${left - 10}" y="${y(v) + 5}" text-anchor="end">${v > 0 ? '+' : ''}${v}</text>`;
  }
  PLAN.forEach((target, i) => {
    const middle = left + band * (i + 0.5);
    svg += `<text x="${middle}" y="${bottom + 26}" text-anchor="middle">${target.cm} cm</text>`;
    if (target.turned) svg += `<text x="${middle}" y="${bottom + 45}" text-anchor="middle">hand turned</text>`;
    const rows = readings.filter((r) => r.cm === target.cm && r.turned === !!target.turned);
    for (const r of rows) {
      const spread = ((r.person % 5) - 2) * 4; // keep different people from hiding each other
      for (const [method, name, side] of [['game', 'This game', -18], ['simple', 'Simple method', 18]]) {
        const x = middle + side + spread;
        const error = r[method] - r.cm;
        const shape = method === 'game'
          ? `<circle class="mark game" cx="${x}" cy="${y(error)}" r="6.5"/>`
          : `<rect class="mark simple" x="${x - 5.5}" y="${y(error) - 5.5}" width="11" height="11" transform="rotate(45 ${x} ${y(error)})"/>`;
        const tip = `${name}, person ${r.person}: measured ${r[method].toFixed(1)} cm, really ${label(r)}`;
        svg += `<g data-tip="${tip}" data-x="${x}" data-y="${y(error)}">${shape}<circle class="hit" cx="${x}" cy="${y(error)}" r="13"/></g>`;
      }
    }
  });
  $('chart').innerHTML = svg;
}

$('chart').addEventListener('pointermove', (event) => {
  const mark = event.target.closest('[data-tip]');
  $('tip').hidden = !mark;
  if (!mark) return;
  const box = $('chart').getBoundingClientRect();
  const parent = $('chart').parentElement.getBoundingClientRect();
  const ratio = box.width / 900;
  $('tip').textContent = mark.dataset.tip;
  const half = $('tip').offsetWidth / 2;
  const x = box.left - parent.left + mark.dataset.x * ratio;
  $('tip').style.left = `${Math.min(parent.width - half, Math.max(half, x))}px`;
  $('tip').style.top = `${box.top - parent.top + mark.dataset.y * ratio}px`;
});
$('chart').addEventListener('pointerleave', () => ($('tip').hidden = true));

function download() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([toCsv(readings)], { type: 'text/csv' }));
  link.download = 'safecracker-accuracy.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

$('start').addEventListener('click', start);
$('record').addEventListener('click', record);
$('undo').addEventListener('click', undo);
$('stop').addEventListener('click', () => stop());
$('download').addEventListener('click', download);
$('erase').addEventListener('click', () => {
  if ($('erase').textContent !== 'Press again to erase') {
    $('erase').textContent = 'Press again to erase';
    return;
  }
  $('erase').textContent = 'Erase all readings';
  readings = [];
  store();
  drawResults();
});
addEventListener('keydown', (event) => {
  if (event.key !== ' ' || event.repeat || event.target.closest('button:not(#record), a')) return;
  if (document.body.dataset.screen !== 'measure') return;
  event.preventDefault();
  record();
});

drawResults();
frame();
