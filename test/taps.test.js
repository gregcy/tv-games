import test from 'node:test';
import assert from 'node:assert/strict';
import { tapGuard } from '../src/public/taps.js';

const setup = () => { const clock = { now: 5000 }; return { clock, guard: tapGuard(() => clock.now) }; };

test('a tap right after the screen changed was meant for the old screen', () => {
  const { clock, guard } = setup();
  guard.showing('roll'); clock.now += 9000;
  guard.showing('question 1');
  clock.now += 150; assert.equal(guard.tooSoon(), true);
  clock.now += 400; assert.equal(guard.tooSoon(), false);
});

test('an update of the same screen blocks nothing', () => {
  const { clock, guard } = setup();
  guard.showing('roll'); guard.showing('choose'); clock.now += 600;
  guard.showing('choose');
  assert.equal(guard.tooSoon(), false);
});

test('the first screen can be tapped at once: there was nothing before it', () => {
  const { guard } = setup();
  guard.showing('join');
  assert.equal(guard.tooSoon(), false);
});
