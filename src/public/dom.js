// Small helpers for building pages. Text always goes in as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  e.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return e;
}
/** Adds a stylesheet and returns its link. Wait for it before measuring anything; a sheet that won't load holds nothing up. */
export const useStyles = href => new Promise(done => { const link = h('link', { rel: 'stylesheet', href, onload: () => done(link), onerror: () => done(link) }); document.head.append(link); });
