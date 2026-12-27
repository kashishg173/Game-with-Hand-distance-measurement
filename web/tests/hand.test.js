import test from 'node:test';
import assert from 'node:assert/strict';
import { Calibrator, HandReader, OneEuro, distanceFrom, median, openness, palmSize } from '../js/hand.js';

const FOCAL = 1000;
const W = 1280;
const H = 720;

/** A simple 3D hand in metres. curl 0 = open, 1 = fist. turn = sideways, tip = forwards (radians). */
function makeHand(cm, { turn = 0, tip = 0, curl = 0 } = {}) {
  const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  world[0] = { x: 0, y: 0.09, z: 0 };
  [5, 9, 13, 17].forEach((k, i) => {
    const x = -0.035 + i * 0.023;
    world[k] = { x, y: 0, z: 0 };
    world[k + 3] = { x, y: -0.08 + curl * 0.09, z: 0 };
  });
  const posed = world.map((p) => ({
    x: p.x * Math.cos(turn),
    y: p.y * Math.cos(tip),
    z: p.x * Math.sin(turn) + p.y * Math.sin(tip),
  }));
  const zoom = FOCAL / (cm / 100);
  const image = posed.map((p) => ({ x: 0.5 + (p.x * zoom) / W, y: 0.5 + (p.y * zoom) / H }));
  return { ...palmSize(image, W, H), open: openness(posed) };
}

const palmAt40 = makeHand(40);
const SCALE = { width: 40 * palmAt40.width, length: 40 * palmAt40.length };

test('distance is recovered across the playing range', () => {
  for (const cm of [28, 40, 62]) assert.ok(Math.abs(distanceFrom(SCALE, makeHand(cm)) - cm) < 0.01);
});

test('turning or tipping the hand does not change the distance', () => {
  for (const pose of [{ turn: 0.6 }, { tip: 0.6 }]) {
    const hand = makeHand(45, pose);
    assert.ok(Math.abs(distanceFrom(SCALE, hand) - 45) < 0.5, `got ${distanceFrom(SCALE, hand)}`);
  }
  assert.ok(SCALE.width / makeHand(45, { turn: 0.6 }).width > 54, 'width alone would be fooled');
});

test('open hands and fists are told apart', () => {
  assert.ok(makeHand(40).open > 1.55);
  assert.ok(makeHand(40, { curl: 1 }).open < 1.3);
});

test('median and filter basics', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const filter = new OneEuro();
  let value;
  for (let i = 0; i < 90; i++) value = filter.next(i % 2 ? 41 : 39, 1 / 30);
  assert.ok(Math.abs(value - 40) < 0.4);
});

test('calibration needs a steady open palm', () => {
  const c = new Calibrator(2);
  const palm = makeHand(40);
  let progress;
  for (let i = 0; i <= 20; i++) progress = c.add(palm, i / 20);
  assert.equal(progress, 0.5);
  assert.equal(c.add({ ...palm, width: palm.width * 1.5 }, 1.1), 0, 'moving restarts');
  assert.equal(c.add({ ...palm, open: 1 }, 1.2), 0, 'a fist restarts');
  for (let t = 2; t <= 4; t += 0.1) c.add(palm, t);
  assert.ok(Math.abs(c.scale.width - SCALE.width) < 1);
  assert.ok(Math.abs(c.scale.length - SCALE.length) < 1);
});

test('calibration cannot finish on a couple of slow frames', () => {
  const c = new Calibrator(2);
  const palm = makeHand(40);
  c.add(palm, 0);
  assert.ok(c.add(palm, 5) < 1);
});

function play(reader, frames) {
  let t = 0;
  return frames.map((hand) => reader.read(hand, (t += 1 / 30)));
}
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i));

test('a fist grabs once, using the distance from before the hand drifted', () => {
  const states = play(new HandReader(SCALE), [
    ...repeat(30, () => makeHand(45)),
    ...repeat(3, () => makeHand(41, { curl: 0.5 })),
    ...repeat(20, () => makeHand(41, { curl: 1 })),
  ]);
  const grabs = states.filter((s) => s.grabbed !== null);
  assert.equal(grabs.length, 1);
  assert.ok(Math.abs(grabs[0].grabbed - 45) < 0.5, `got ${grabs[0].grabbed}`);
});

test('arriving as a fist is not a grab', () => {
  const states = play(new HandReader(SCALE), repeat(30, () => makeHand(45, { curl: 1 })));
  assert.ok(states.every((s) => s.grabbed === null));
});

test('speed is measured, and a hand appearing is not a jerk', () => {
  const steady = play(new HandReader(SCALE), [null, ...repeat(20, () => makeHand(30))]);
  assert.ok(steady.every((s) => s.speed < 1));
  const moving = play(new HandReader(SCALE), repeat(40, (i) => makeHand(62 - i * 0.8))); // 24 cm/s
  assert.ok(Math.abs(moving.at(-1).speed - 24) < 5, `got ${moving.at(-1).speed}`);
});

test('jerks are noticed on fast and slow computers, brisk moves are not', () => {
  const peak = (fps, cmPerSecond) => {
    const reader = new HandReader(SCALE);
    let max = 0;
    for (let i = 0; i < fps * 3; i++) {
      const t = i / fps;
      const cm = 60 - Math.min(30, Math.max(0, t - 1.5) * cmPerSecond);
      max = Math.max(max, reader.read(makeHand(cm), t).speed);
    }
    return max;
  };
  for (const fps of [30, 15, 8, 5]) {
    assert.ok(peak(fps, 100) > 60, `jerk at ${fps} fps`);
    assert.ok(peak(fps, 40) < 60, `brisk move at ${fps} fps`);
  }
});
