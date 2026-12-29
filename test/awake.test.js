import test from 'node:test';
import assert from 'node:assert/strict';
import { keepAwake } from '../src/public/awake.js';

function phone() {
  const locks = [], held = () => locks.filter(l => !l.gone).length;
  const wakeLock = { request: async () => { const l = new EventTarget(); l.release = async () => { l.gone = true; l.dispatchEvent(new Event('release')); }; locks.push(l); return l; } };
  return { locks, held, awake: keepAwake(wakeLock) };
}
const settled = () => new Promise(r => setTimeout(r));

test('the screen stays on during a game, with one lock, and may go off after it', async () => {
  const { awake, held, locks } = phone();
  awake(true); awake(true); await settled(); awake(true); await settled();
  assert.deepEqual([held(), locks.length], [1, 1]);
  awake(false); await settled(); assert.equal(held(), 0);
  awake(true); await settled(); assert.equal(held(), 1);
});

test('a game that ends while the phone is still asking leaves nothing on', async () => {
  const { awake, held } = phone();
  awake(true); awake(false); await settled();
  assert.equal(held(), 0);
});

test('when the phone lets go by itself, it can be asked again', async () => {
  const { awake, held, locks } = phone();
  awake(true); await settled(); await locks[0].release(); assert.equal(held(), 0);
  awake(true); await settled(); assert.equal(held(), 1);
});

test('a phone that cannot or will not is no problem', async () => {
  keepAwake(undefined)(true);
  let asked = 0; const awake = keepAwake({ request: async () => { asked++; throw new Error('low battery'); } });
  awake(true); await settled(); awake(true); await settled();
  assert.equal(asked, 2);
});
