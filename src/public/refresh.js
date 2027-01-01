/** Returns a function that takes the mark of every view, and says whether this page is out of date. The first time it is, it reloads. */
export function watchMark(reload = () => location.reload()) {
  let first, old = false;
  return mark => {
    first ??= mark;
    if (mark !== first && !old) { old = true; reload(); }
    return old;
  };
}
