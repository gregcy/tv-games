/**
 * Decides which game is on the page. `open(id)` loads a game and returns { show, hide, render }; it is asked once for each.
 * `left()` is called when the game that was showing goes. A page may have been asleep and go from one game straight into
 * another, so that is noticed by the game's id and not by seeing the lobby.
 */
export function createHost({ open, left }) {
  const games = new Map();
  let wanted = null, showing = null; // the last view asked for; { id, game }
  return {
    /** Draws a view, or with null takes the game away. Returns { name } (what the game called its screen), or null if nothing was drawn. */
    async draw(view) {
      wanted = view;
      if (showing && showing.id !== view?.gameId) { const { game } = showing; showing = null; game.hide(); left(); }
      if (!view) return null;
      const id = view.gameId;
      if (!games.has(id)) games.set(id, open(id));
      const game = await games.get(id);
      if (wanted !== view) return null; // something newer came while it was loading
      if (!showing) { game.show(); showing = { id, game }; }
      return { name: game.render(view) };
    }
  };
}
