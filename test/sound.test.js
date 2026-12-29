import test from 'node:test';
import assert from 'node:assert/strict';
import { speaker } from '../src/public/sound.js';

function fake(state) {
  const made = [], param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const context = { state, currentTime: 1, destination: {}, onstatechange: null, made,
    createGain: () => ({ gain: param(), connect() {} }), createOscillator: () => { const o = { frequency: param(), connect() {}, start() { made.push(o); }, stop() {} }; return o; },
    async resume() { context.state = 'running'; context.onstatechange?.(); } };
  return context;
}

test('while the browser blocks sound nothing is saved up, and a press turns it on', async () => {
  const context = fake('suspended'), s = speaker(context), heard = [];
  s.onChange(on => heard.push(on));
  s.tone(440, 0, .1, .2);
  assert.equal(context.made.length, 0);
  await s.unlock();
  s.tone(440, 0, .1, .2);
  assert.equal(context.made.length, 1);
  assert.deepEqual(heard, [false, true]);
});

test('a browser without sound still works', async () => {
  const s = speaker(null), heard = [];
  s.onChange(on => heard.push(on)); s.tone(440, 0, .1, .2); s.bell(440, 0, .2); await s.unlock();
  assert.deepEqual(heard, [true]); // nothing to ask for
});
