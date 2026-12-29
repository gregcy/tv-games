/** Calls tell(true) when there has been no news for `ms`, and tell(false) at the next. Returns the function to call with news. */
export function restAfter(ms, tell) {
  let timer = null, resting = false;
  return () => {
    clearTimeout(timer);
    if (resting) tell(resting = false);
    timer = setTimeout(() => tell(resting = true), ms);
  };
}
