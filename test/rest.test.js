import test from 'node:test';
import assert from 'node:assert/strict';
import { restAfter } from '../src/public/rest.js';

test('rests after a while without news, and wakes at the next', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const told = [], news = restAfter(1000, resting => told.push(resting));
  news(); t.mock.timers.tick(999); assert.deepEqual(told, []);
  t.mock.timers.tick(1); assert.deepEqual(told, [true]);
  t.mock.timers.tick(5000); assert.deepEqual(told, [true]);
  news(); assert.deepEqual(told, [true, false]);
  t.mock.timers.tick(1000); assert.deepEqual(told, [true, false, true]);
});

test('news in between starts the wait again', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const told = [], news = restAfter(1000, resting => told.push(resting));
  for (let i = 0; i < 5; i++) { news(); t.mock.timers.tick(900); }
  assert.deepEqual(told, []);
});
