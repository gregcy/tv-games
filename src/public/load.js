import { useStyles } from './dom.js';

/**
 * Loads a game for the 'phone' or 'tv' page and returns what the host needs. Each game mounts in an element of its own, which
 * is only in the page while it shows, and its styles only count then. `leaving(screen)` is called on the game's screen when it goes.
 */
export async function openGame({ page, id, socket, options, leaving }) {
  const [module, link] = await loadGame(page, id, socket);
  // A game may style #game itself, so its element has to be #game and not something inside it.
  const element = document.getElementById('game').cloneNode(false);
  let screen;
  const styles = on => { if (link.sheet) link.sheet.disabled = !on; }; // not link.disabled: that loads the sheet again
  styles(false);
  return {
    show() { styles(true); element.hidden = false; document.getElementById('game').replaceWith(element); screen ??= module.mount(element, options); },
    hide() { leaving?.(screen); element.hidden = true; styles(false); },
    render: view => screen.render(view)
  };
}

/**
 * Loads the game's own page ('phone' or 'tv') and its styles. If that fails, starts the whole page afresh once the server
 * answers again, because a browser may remember a failed file for as long as the page is open.
 */
async function loadGame(name, id, socket) {
  try { return await Promise.all([import(`/game/${id}/${name}.js`), useStyles(`/game/${id}/${name}.css`)]); }
  catch (e) {
    console.error(e);
    await new Promise(done => setTimeout(done, 3000));
    if (!socket.connected) await new Promise(done => socket.once('connect', done));
    location.reload();
    return new Promise(() => {}); // nothing more happens on this page
  }
}
