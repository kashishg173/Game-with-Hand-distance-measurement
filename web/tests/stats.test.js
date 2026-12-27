import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, toCsv } from '../js/stats.js';

const readings = [
  { person: 1, cm: 30, turned: false, game: 31, simple: 33 },
  { person: 2, cm: 50, turned: true, game: 47, simple: 60 },
];

test('errors are averaged without over and under cancelling out', () => {
  assert.deepEqual(summarise(readings, 'game'), { average: 2, worst: 3, readings: 2, people: 2 });
  assert.equal(summarise(readings, 'simple').average, 6.5);
  assert.equal(summarise([], 'game'), null);
});

test('CSV has a header and one line per reading', () => {
  assert.equal(toCsv(readings), 'person,real_cm,hand_turned,game_cm,simple_cm\n1,30,no,31.00,33.00\n2,50,yes,47.00,60.00\n');
});
