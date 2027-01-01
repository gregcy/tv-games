# Making a game

A game is a folder named after its id, which may have small letters, numbers and dashes:

```
my-game/
  game.js        the rules, as a default export
  public/        phone.js, phone.css, tv.js, tv.css, and anything else the screens need
```

It must not need `node_modules`: use what Node and the engine provide.

## game.js

```js
export default {
  engine: 1,                     // the version of this agreement
  id: 'my-game',                 // the same as the folder
  name: 'My game', credit: '',   // the credit is shown on the TV while people join
  minPlayers: 2, maxPlayers: 4,
  settings: [{ key: 'length', label: 'Length', options: [['short', 'Short'], ['long', 'Long']], default: 'short' }],
  publicDir: new URL('./public/', import.meta.url),
  create({ db, random, now, log }) { return { ready, start, act, view, isOver, close }; }
};
```

`db` is the game's own SQLite file (`node:sqlite`). The engine uses a table called `saved` in it; add others as you like.

| Function | What it does |
|---|---|
| `ready()` | `null`, or why a game can't start yet |
| `start({ players, settings })` | The first state. Players are `{ id, name, colour }`; `colour` is a number from 0 |
| `act(state, playerId, action)` | The next state. Never change the old one |
| `view(state, viewer)` | What one screen may see. `viewer` is `{ kind: 'tv' }` or `{ kind: 'phone', playerId }`, where `playerId` can be `null`. Leave out anything secret |
| `isOver(state)` | Whether the game has ended |
| `remove(state, playerId)` | Optional: the state without this player, who has gone home. Without it nobody can be removed |
| `close()` | The server is stopping |

The state is saved as JSON after every action, before any screen hears of it.

To refuse an action, throw an error with `refused: true`. The player sees its message. Any other error is logged, and nothing changes.

```js
class Refused extends Error { refused = true; }
```

## The screens

`tv.js` exports `mount(root)`, and `phone.js` exports `mount(root, { act, newGame, shake })`. Both return `{ render(view) }`, which is called with every new view: `view.game` is what your `view()` returned, next to `view.stage` (`'playing'` or `'over'`), `view.players` and, on a phone, `view.you`.

- The TV's `root` is always 1920 by 1080; the engine scales it. `render(null)` means the game was left.
- Other games may be played in between. `mount` is called once; while another game or the lobby is showing, `root` is not in the page and your styles don't apply. Both come back for the next `render()`.
- `act(action)` sends an action. Late and repeated taps are dropped.
- On a phone, `render()` may return a name for the screen. When the name changes, taps don't count for half a second, so that a double tap can't press a button on the next screen.
- For screens your game opens by itself, without the server, `/base/taps.js` has the same `tapGuard()`.
- `shake.when(fn)` calls `fn` when the phone is shaken firmly; `shake.when(null)` stops that. Set it in every `render()`, so that a shake only counts when it means something. Always offer a button as well.
- `shake.state` is `'on'`, `'off'`, or `'ask'`: then show a button that calls `shake.ask()`, because an iPhone only gives permission after a tap. `render()` is called again when the state changes. Phones only allow this over https.
- `/base/dom.js` has `h(tag, props, ...children)` for building pages; text is always put in as text.
- `/base/sound.js` has `sound.tone()` and `sound.bell()`, for the TV.
- `.body`, `.foot`, `.big` and `.quiet` in `/base/phone.css` give you the engine's own look.

## Testing

`testing.js` starts a server and plays over real connections. See `test/app.test.js`. `test/games/counter/` is a second tiny game, with a setting.
