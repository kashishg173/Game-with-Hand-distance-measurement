// Everything that draws on the game page.
import { FAR_CM, NEAR_CM, dialPosition } from './game.js';

export const $ = (id) => document.getElementById(id);

const SWEEP = 324; // degrees the dial turns across the whole range

/** Dial and ruler are both marked in centimetres. */
export function buildScales() {
  let marks = '';
  let ticks = '';
  for (let cm = NEAR_CM; cm <= FAR_CM; cm++) {
    const major = cm % 5 === 0;
    const at = dialPosition(cm);
    marks += `<g transform="rotate(${(at * SWEEP).toFixed(2)} 200 214)">
      <path d="M200 72v${major ? 20 : 11}" stroke-width="${major ? 3.5 : 1.8}"/>
      ${major ? `<text x="200" y="114">${cm}</text>` : ''}</g>`;
    ticks += `<i style="left:${at * 100}%" ${major ? `data-cm="${cm}"` : ''}></i>`;
  }
  $('marks').innerHTML = marks;
  $('ticks').innerHTML = ticks;
}

/** Points the dial and the ruler at a distance. */
export function drawDistance(cm) {
  $('marker').hidden = cm === null;
  if (cm === null) return;
  const at = dialPosition(cm);
  $('safe').style.setProperty('--turn', `${(-SWEEP * at).toFixed(1)}deg`);
  $('marker').style.setProperty('--at', at.toFixed(4));
  $('reading').textContent = `${Math.round(cm)} cm`;
}

/** The lamps on the door and the pins on the ruler. */
export function drawFound(game) {
  const total = game.combination.length;
  $('found').textContent = `${game.step} of ${total}`;
  $('lamps').innerHTML = game.combination
    .map((_, i) => `<circle class="${i < game.step ? 'done' : ''}" cx="${40 + i * 24}" cy="40" r="8"/>`)
    .join('');
  $('pins').innerHTML = game.combination
    .slice(0, game.step)
    .map((cm) => `<b style="--at:${dialPosition(cm)}"></b>`)
    .join('');
}

/** The wall colour: '' (grey), 'spot' or 'won' (yellow), 'busted' (red). */
export function setMood(mood) {
  for (const name of ['spot', 'won', 'busted']) document.body.classList.toggle(name, name === mood);
}

/** Switches screen and puts keyboard focus on its main button. */
export function show(screen) {
  document.body.dataset.screen = screen;
  document.querySelector(`[data-for=${screen}] [data-main]`)?.focus({ preventScroll: true });
}

export function setMeter(id, value) {
  $(id).firstElementChild.style.width = `${value * 100}%`;
  $(id).setAttribute('aria-valuenow', Math.round(value * 100));
}

/** Runs a CSS animation again from the start. */
export function replay(element, className) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

export function say(headline, detail) {
  if ($('hint').textContent !== headline) $('hint').textContent = headline;
  $('detail').textContent = detail;
}
