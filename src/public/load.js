import { useStyles } from './dom.js';

/**
 * Loads the game's own page ('phone' or 'tv') and its styles. If that fails, starts the whole page afresh once the server
 * answers again, because a browser may remember a failed file for as long as the page is open.
 */
export async function loadGame(name, id, socket) {
  try { return (await Promise.all([import(`/game/${id}/${name}.js`), useStyles(`/game/${id}/${name}.css`)]))[0]; }
  catch (e) {
    console.error(e);
    await new Promise(done => setTimeout(done, 3000));
    if (!socket.connected) await new Promise(done => socket.once('connect', done));
    location.reload();
    return new Promise(() => {}); // nothing more happens on this page
  }
}
