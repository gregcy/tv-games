// Sounds made on the spot, without files. Browsers keep a page silent until somebody presses something.
export function speaker(context) {
  const on = () => !context || context.state === 'running';
  function tone(freq, at, length, volume, type = 'sine') {
    if (!context || !on()) return; // otherwise everything missed would play at once later
    const t = context.currentTime + at, o = context.createOscillator(), g = context.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(volume, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + length);
    o.connect(g); g.connect(context.destination); o.start(t); o.stop(t + length + .05);
  }
  return {
    tone,
    bell(freq, at, volume) { tone(freq, at, 1.6, volume); tone(freq * 2.76, at, .7, volume * .35); tone(freq * 5.4, at, .3, volume * .15); },
    async unlock() { if (!on()) await context.resume(); },
    /** Tells now, and on every change, whether sound works. */
    onChange(tell) { tell(on()); if (context) context.onstatechange = () => tell(on()); }
  };
}

let context = null;
try { context = new globalThis.AudioContext(); } catch { /* no sound here */ }
export const sound = speaker(context);
