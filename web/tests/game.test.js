import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR_CM, Game, NEAR_CM, SAFES, dialPosition, formatTime, makeCombination, toleranceFor } from '../js/game.js';

test('combinations are reachable and never repeat a spot', () => {
  for (let i = 0; i < 2000; i++) {
    const numbers = makeCombination();
    assert.equal(numbers.length, 3);
    numbers.forEach((n, j) => {
      assert.ok(n > NEAR_CM && n < FAR_CM);
      if (j) assert.ok(Math.abs(n - numbers[j - 1]) >= 7);
    });
  }
});

test('three good guesses open the safe', () => {
  const game = new Game(1, { combination: [35, 50, 40] });
  assert.equal(game.guess(36), 'locked');
  assert.equal(game.guess(50), 'locked');
  assert.equal(game.guess(38), 'open');
  assert.equal(game.averageMiss, 1);
  assert.equal(game.guess(40), null, 'no more guesses once open');
});

test('three wrong guesses set off the alarm, even with some calming between', () => {
  const game = new Game(1, { combination: [35, 50, 40] });
  assert.equal(game.guess(60), 'wrong');
  for (let i = 0; i < 100; i++) game.tick(0.05);
  assert.equal(game.guess(60), 'wrong');
  for (let i = 0; i < 100; i++) game.tick(0.05);
  assert.equal(game.step, 0);
  assert.equal(game.guess(60), 'busted');
});

test('jerky movement raises the alarm, but only once per jerk', () => {
  const game = new Game(1, { combination: [35, 50, 40] });
  assert.equal(game.tick(0.03, 100), 'jerk');
  assert.equal(game.tick(0.03, 100), null);
  assert.equal(game.tick(0.03, 20), null);
  assert.ok(game.alarm > 0.1 && game.alarm < 0.13);
});

test('there is one click on reaching the spot, and a wobble does not repeat it', () => {
  const game = new Game(1, { combination: [35, 50, 40] }); // tolerance is 3 cm
  assert.equal(game.feel(45), false);
  assert.equal(game.feel(37.9), true);
  assert.equal(game.feel(38.3), false);
  assert.equal(game.onSpot, true);
  assert.equal(game.feel(37.9), false);
  assert.equal(game.feel(45), false);
  assert.equal(game.onSpot, false);
  assert.equal(game.feel(36), true, 'coming back clicks again');
  assert.equal(game.feel(null), false);
});

test('a fist always counts while the safe says you are on the spot', () => {
  const game = new Game(1, { combination: [35, 50, 40] });
  game.feel(37.9);
  game.feel(38.7);
  assert.equal(game.onSpot, true);
  assert.equal(game.guess(38.7), 'locked');
  assert.equal(game.onSpot, false);
});

test('safes get harder, with a floor', () => {
  assert.ok(toleranceFor(2) < toleranceFor(1));
  assert.ok(Math.abs(toleranceFor(SAFES) - 1.4) < 1e-9);
  assert.equal(toleranceFor(50), 1.4);
});

test('dial position and time format', () => {
  assert.equal(dialPosition(FAR_CM), 0);
  assert.equal(dialPosition(NEAR_CM), 1);
  assert.equal(dialPosition(5), 1);
  assert.equal(formatTime(65.9), '1:05');
});

test('practice mode never raises the alarm', () => {
  const game = new Game(1, { practice: true, combination: [35, 50, 40] });
  for (let i = 0; i < 10; i++) assert.equal(game.guess(60), 'wrong');
  assert.equal(game.tick(0.03, 500), 'jerk');
  assert.equal(game.alarm, 0);
  assert.equal(game.status, 'playing');
});
