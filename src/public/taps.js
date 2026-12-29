// A second tap of a double tap lands on whatever is on the screen by then. So taps don't count just after it changed.
const SETTLE = 500;

export function tapGuard(now = () => performance.now()) {
  let name = null, since = -Infinity;
  return {
    /** Say which screen is showing, every time it is drawn. The same name again means only details changed. */
    showing(next) { if (next !== name) { if (name !== null) since = now(); name = next; } },
    tooSoon: () => now() - since < SETTLE
  };
}
