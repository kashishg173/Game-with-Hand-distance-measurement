import test from 'node:test';
import assert from 'node:assert/strict';
import { Save } from '../js/storage.js';
import { SAFES } from '../js/game.js';

function fakeStorage(initial = null) {
  let value = initial;
  return { getItem: () => value, setItem: (_, v) => (value = v) };
}

test('settings, unlocked safes and best times survive a reload', () => {
  const storage = fakeStorage();
  const first = new Save(storage);
  first.set('volume', 0.3);
  assert.equal(first.win(1, 20), true);
  assert.equal(first.win(1, 25), false, 'slower is not a best');
  assert.equal(first.win(1, 15), true);
  const second = new Save(storage);
  assert.equal(second.settings.volume, 0.3);
  assert.equal(second.unlocked, 2);
  assert.equal(second.best[1], 15);
});

test('practice wins unlock the next safe but set no time', () => {
  const save = new Save(fakeStorage());
  assert.equal(save.win(1, 5, true), false);
  assert.equal(save.unlocked, 2);
  assert.equal(save.best[1], undefined);
});

test('the total appears once every safe has a time', () => {
  const save = new Save(fakeStorage());
  for (let level = 1; level <= SAFES; level++) {
    assert.equal(save.totalBest, null);
    save.win(level, 10);
  }
  assert.equal(save.totalBest, 10 * SAFES);
  assert.equal(save.unlocked, SAFES);
  save.erase();
  assert.equal(save.unlocked, 1);
  assert.equal(save.totalBest, null);
});

test('damaged or blocked storage falls back to defaults', () => {
  assert.equal(new Save(fakeStorage('{oops')).unlocked, 1);
  assert.equal(new Save(fakeStorage('{"unlocked":"x"}')).unlocked, 1);
  const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  const save = new Save(blocked);
  save.set('calm', true);
  assert.equal(save.settings.calm, true);
});
