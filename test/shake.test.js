import test from 'node:test';
import assert from 'node:assert/strict';
import { shakeDetector, createShake } from '../src/public/shake.js';

/** Feeds a movement to a detector, 60 times a second, and says when it was a shake. */
function feel(movement, seconds, { gravity = false, detector = shakeDetector() } = {}) {
  const hits = [];
  for (let i = 0; i < seconds * 60; i++) {
    const s = i / 60, a = movement(s), t = s * 1000;
    const event = gravity ? { acceleration: { x: null, y: null, z: null }, accelerationIncludingGravity: { x: a.x, y: a.y + 5.6, z: a.z + 8 } } : { acceleration: a };
    if (detector(event, t)) hits.push(Math.round(t));
  }
  return hits;
}
const wave = (hertz, strength) => s => ({ x: strength * Math.sin(2 * Math.PI * hertz * s), y: strength * .3 * Math.sin(2 * Math.PI * hertz * s), z: 0 });

test('a firm shake counts within a second, slow or fast, with or without a gyroscope', () => {
  for (const hertz of [2.5, 4, 6]) for (const gravity of [false, true]) {
    const [first] = feel(wave(hertz, 25), 1, { gravity });
    assert.ok(first < 1000, `${hertz} Hz, gravity ${gravity}: ${first}`);
  }
});

test('one long shake counts once', () => assert.equal(feel(wave(4, 25), 1.6).length, 1));

test('everyday movements are not a shake', () => {
  const still = () => ({ x: 0, y: 0, z: 0 });
  const moves = {
    'lying still': still,
    walking: wave(2, 6),
    'picking it up': s => s < .7 ? { x: 0, y: 9 * Math.sin(2 * Math.PI * s / .7), z: 4 } : still(),
    'one hard swing and stop': s => s < .5 ? { x: 28 * Math.sin(2 * Math.PI * s / .5), y: 0, z: 0 } : still(),
    'a knock on the table': s => ({ x: 0, y: 0, z: 60 * Math.exp(-s * 40) * Math.cos(2 * Math.PI * 25 * s) }),
    'turning it over': s => ({ x: 0, y: 0, z: 0 })
  };
  for (const [name, move] of Object.entries(moves)) for (const gravity of [false, true]) assert.deepEqual(feel(move, 2, { gravity }), [], name);
});

test('a sensor that reports nothing is no shake and no error', () => {
  const detector = shakeDetector();
  assert.equal(detector({ acceleration: null, accelerationIncludingGravity: null }, 0), false);
  assert.equal(detector({ acceleration: { x: null, y: null, z: null }, accelerationIncludingGravity: { x: null, y: null, z: null } }, 9), false);
});

function phone({ permission, allowed = () => true } = {}) {
  const target = new EventTarget(), changes = [];
  class Motion extends Event { constructor(a) { super('devicemotion'); this.acceleration = a; } }
  if (permission) Motion.requestPermission = permission;
  const shake = createShake({ target, Motion, allowed, changed: () => changes.push(shake.state) });
  let t = 0;
  const move = (movement = wave(4, 25), seconds = 1) => { for (let i = 0; i < seconds * 60; i++) { const e = new Motion(movement(i / 60)); Object.defineProperty(e, 'timeStamp', { value: t += 1000 / 60 }); target.dispatchEvent(e); } };
  return { shake, changes, move, wait: ms => { t += ms; } };
}
const settled = () => new Promise(r => setTimeout(r));

test('a shake does what the game asked for, and nothing once it stops asking', () => {
  const { shake, move, wait } = phone(); let rolls = 0;
  shake.when(() => rolls++); move(); assert.equal(rolls, 1);
  shake.when(null); wait(3000); move(); assert.equal(rolls, 1);
});

test('a shake that began before it counted has to be started again', () => {
  const { shake, move } = phone(); let rolls = 0;
  move(wave(4, 25), .3); shake.when(() => rolls++); move(wave(4, 25), .15);
  assert.equal(rolls, 0);
});

test('drawing the same screen again does not interrupt a shake', () => {
  const { shake, move } = phone(); let rolls = 0;
  shake.when(() => rolls++); move(wave(4, 25), .3); shake.when(() => rolls++); move(wave(4, 25), .5);
  assert.equal(rolls, 1);
});

test('the page can hold shakes back', () => {
  let open = true; const { shake, move, wait } = phone({ allowed: () => !open }); let rolls = 0;
  shake.when(() => rolls++); move(); assert.equal(rolls, 0);
  open = false; wait(3000); move(); assert.equal(rolls, 1);
});

test('it is on only once the sensor really reports something', () => {
  const { shake, move, changes } = phone();
  assert.equal(shake.state, 'off');
  move(() => ({ x: null, y: null, z: null }), .1); assert.equal(shake.state, 'off');
  move(() => ({ x: 0, y: 0, z: 0 }), .1); assert.equal(shake.state, 'on');
  assert.deepEqual(changes, ['on']);
});

test('where permission is needed, a tap asks for it', async () => {
  let tapped = false;
  const { shake, move } = phone({ permission: async () => { if (!tapped) throw new Error('needs a tap'); return 'granted'; } });
  await settled(); assert.equal(shake.state, 'ask');
  tapped = true; await shake.ask(); move(() => ({ x: 0, y: 0, z: 0 }), .1);
  assert.equal(shake.state, 'on');
});

test('permission given earlier is used without asking, and a no is accepted', async () => {
  const yes = phone({ permission: async () => 'granted' }); await settled();
  yes.move(() => ({ x: 0, y: 0, z: 0 }), .1); assert.equal(yes.shake.state, 'on');
  let answer = () => { throw new Error('needs a tap'); };
  const no = phone({ permission: async () => answer() }); await settled();
  answer = () => 'denied'; await no.shake.ask();
  assert.equal(no.shake.state, 'off');
});

test('a phone without the sensor stays off', () => {
  const shake = createShake({ target: new EventTarget(), Motion: undefined, allowed: () => true, changed() {} });
  shake.when(() => {}); assert.equal(shake.state, 'off');
});
