/** Keeps the screen on while wanted. Phones only allow it over https, and let go by themselves when the page is hidden. */
export function keepAwake(wakeLock) {
  let wanted = false, lock = null, asking = false;
  return async on => {
    wanted = on;
    if (!on) { lock?.release(); return; }
    if (lock || asking || !wakeLock) return;
    asking = true;
    try {
      const got = await wakeLock.request('screen');
      lock = got; got.addEventListener('release', () => { if (lock === got) lock = null; });
      if (!wanted) got.release();
    } catch { /* not now: a low battery, or a hidden page */ }
    finally { asking = false; }
  };
}
