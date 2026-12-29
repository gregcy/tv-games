// Notices a firm shake of the phone. A game says what a shake does with when(); see docs/making-a-game.md.
const FIRM = 13;       // m/s², without gravity. Lower it if people have to shake too hard
const JOLTS = 4;       // each in the opposite direction to the one before: there, back, there, back
const WITHIN = 1000;   // ms for all of them
const APART = 60;      // ms between two. A knock on the table bounces much faster
const REST = 1500;     // ms after a shake before the next can count

const real = a => a && typeof a.x === 'number' && typeof a.y === 'number' && typeof a.z === 'number';

/** Returns a function that takes each motion event and its time, and says whether that completed a shake. */
export function shakeDetector() {
  let gravity = null, jolts = [], quietUntil = -Infinity;
  return ({ acceleration, accelerationIncludingGravity: all }, t) => {
    let a = acceleration;
    if (!real(a)) { // no gyroscope: gravity is what stays the same
      if (!real(all)) return false;
      gravity ??= { x: all.x, y: all.y, z: all.z };
      for (const k of ['x', 'y', 'z']) gravity[k] += (all[k] - gravity[k]) * .03;
      a = { x: all.x - gravity.x, y: all.y - gravity.y, z: all.z - gravity.z };
    }
    if (t < quietUntil || Math.hypot(a.x, a.y, a.z) < FIRM) return false;
    jolts = jolts.filter(j => t - j.t < WITHIN);
    const last = jolts.at(-1);
    if (last && (t - last.t < APART || a.x * last.x + a.y * last.y + a.z * last.z >= 0)) return false;
    jolts.push({ x: a.x, y: a.y, z: a.z, t });
    if (jolts.length < JOLTS) return false;
    jolts = []; quietUntil = t + REST;
    return true;
  };
}

/** `allowed` says whether a shake may count now, `changed` hears when `state` has changed. */
export function createShake({ target, Motion, allowed, changed }) {
  let action = null, felt = shakeDetector(), listening = false;
  const shake = {
    /** 'on', 'ask' (the phone wants a tap on a button that calls ask() first), or 'off' */
    state: 'off',
    /** What a shake does from now on, or null for nothing. */
    when(next) { if (Boolean(next) !== Boolean(action)) felt = shakeDetector(); action = next; },
    async ask() {
      let answer; try { answer = await Motion.requestPermission(); } catch { answer = 'denied'; }
      if (answer === 'granted') listen();
      set('off'); // turns on with the first report from the sensor
    }
  };
  function set(state) { if (state !== shake.state) { shake.state = state; changed(); } }
  function listen() {
    if (listening) return;
    listening = true;
    target.addEventListener('devicemotion', e => {
      if (shake.state !== 'on' && (real(e.acceleration) || real(e.accelerationIncludingGravity))) set('on');
      if (action && felt(e, e.timeStamp) && allowed()) action();
    });
  }
  if (typeof Motion?.requestPermission === 'function')
    Promise.resolve().then(() => Motion.requestPermission()).then(answer => { if (answer === 'granted') listen(); else set('ask'); }, () => set('ask')); // works without a tap if allowed earlier
  else if (Motion) listen();
  return shake;
}
