# Choosing a game in the lobby: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Several games run on one server, and any phone picks which one to play in the lobby.

**Architecture:** All installed games are started together, each with its own SQLite file. The one `Table` gets a file of its own and remembers which game is chosen. On the pages, a small host keeps one element and one set of styles per game and shows only the chosen game's.

**Tech Stack:** Node 24 (plain modules, `node:test`, `node:sqlite`), Express 5, Socket.IO 4. Nothing new.

**Spec:** `docs/specs/2026-12-31-game-picker-design.md`

## Global Constraints

- The agreement with games doesn't change: `ENGINE` stays `1`, and trivia works without edits.
- `createApp` and `startApp` still accept one `definition` with one `dataFile`; the table then stays in that file.
- `src/table.js` knows nothing about the network, files or any particular game.
- Ids match `^[a-z0-9][a-z0-9-]*$`. The table's file is `_table.sqlite`. A game's files are at `/game/<id>/`.
- Text on pages goes in as text (`h()`), never as HTML. Messages are plain and in sentence case.
- Refusals throw `Refused`; the player sees the message.
- No new dependencies. Tests never use the internet. `npm test` runs them all.
- Work on a branch `game-picker`. **Never push to `main` without Greg's go-ahead: a push publishes the image.**
- End commits with the attribution line in force. Keep Plane item OP-19 up to date.

## Review Focus

1. **One phone taps Start while another picks a different game:** the first counts, the other does nothing. (Task 3)
2. **More people are seated than the game takes,** because the engine fell back to another game: starting is refused with the reason, and nobody is thrown out. (Task 2)
3. **A phone or TV sleeps through the lobby** and wakes up in a different game: nothing of the old one is left, and a shake does nothing. (Task 4)
4. **Games are switched there and back while files are still loading:** only the last one is drawn, and each is mounted once. (Task 4)
5. **A game's data file is damaged:** that game can't run and says why; the server and the other games carry on. (Task 1)

## Files

```
src/games.js               + id check, startGames, lastTable, whyNoGame; chooseGame goes
src/mark.js                new: markOf, a fingerprint of files
src/table.js               several games, choose, a game that can't run
src/app.js, src/server.js  several games, /game/<id>/, the mark
src/public/host.js         new: which game is on the page (no DOM, so it can be tested)
src/public/refresh.js      new: reload when the mark changes
src/public/load.js         opens a game: its module, styles and element
src/public/phone.js, tv.js, tv.html, phone.css, tv.css
test/games/counter/        new: a second tiny game, for tests
test/host.test.js, test/refresh.test.js, test/mark.test.js   new
README.md, docs/making-a-game.md, package.json (1.3.0)
```

---

### Task 1: Start every installed game

**Files:** Modify `src/games.js`. Create `test/games/counter/game.js`, `test/games/counter/public/{phone,tv}.{js,css}`. Test `test/games.test.js`.

**Interfaces — Produces:**

```js
findGames(folder)            // as now, each entry also has `folder` (absolute path) and `name` (definition.name, or the id)
startGames(found, { dataFile, random, now, log, gameOptions = {} })
  // dataFile: id => path. Returns, in the same order, { id, name, folder, definition, game, store } or { id, name, folder, problem }
lastTable(games, dataFile)   // the most recently saved table in the games' own files, in the new shape, or null
whyNoGame(games)             // the message for the screens when none can run
```

The new shape of a saved table: `{ step, stage, asking, players, game, gameId, settings: { [gameId]: {…} }, savedAt }`. The old one has no `gameId`, and `settings` is that game's own (or missing).

- [ ] **Step 1: Make the counter game.** Id `counter`, name `Counter`, `minPlayers: 2, maxPlayers: 3`, one setting `{ key: 'goal', label: 'Goal', options: [['2', 'Two'], ['5', 'Five']], default: '2' }`. Anyone sends `{ type: 'count' }`; the state is `{ count, goal }`; it is over when `count >= goal`. Anything else is refused with "Not now". It has `remove` (returns the state). Each screen shows the count in an `h1`; the phone has a **Count** button, and **Play again** when it is over. `tv.js` handles `render(null)`. Its CSS turns `.center` and `h1` green, so that leaking styles are easy to see.

- [ ] **Step 2: Write the failing tests** in `test/games.test.js`. Keep the tests for `findGames`; replace those that use `chooseGame` by the same cases through `found.problem` and `whyNoGame`.

```js
test('an id must be fit for an address', async () => {
  const [game] = await found({ 'My Game': good('My Game') });
  assert.equal(game.problem, 'its folder’s name may only have small letters, numbers and dashes');
});

test('a game that fails to start, or has a damaged file, does not stop another', async () => {
  // folders: one (good), two (create() throws new Error('no disk')), three (good, but three.sqlite holds 'not a database'.repeat(100))
  assert.deepEqual(games.map(g => [g.id, Boolean(g.game)]), [['one', true], ['three', false], ['two', false]]);
  assert.equal(games[2].problem, 'no disk');
  assert.ok(games[1].problem);
});

test('the table saved last is taken over, whichever game it was in', async () => {
  // one.sqlite: old shape, savedAt 5, no settings. two.sqlite: old shape, savedAt 9, settings { length: 'short' }; two can't run
  const table = lastTable(games, dataFile);
  assert.deepEqual([table.gameId, table.savedAt, table.settings], ['two', 9, { two: { length: 'short' } }]);
  // and null when no file has a table; a missing file is not created
});

test('why there is no game to play', () => {
  assert.equal(whyNoGame([]), 'No game is installed yet');
  assert.equal(whyNoGame([{ id: 'one', name: 'One', problem: 'a typo' }]), 'One can’t run: a typo');
});
```

- [ ] **Step 3: Run** `node --test test/games.test.js`. Expected: FAIL, `startGames` is not exported.
- [ ] **Step 4: Implement.** In `startGames`, opening the store and `create()` share one `try`; on failure close the store if it was opened, and use `e.message`. `lastTable` reads running games through their `store`, and for the others opens the file only if it exists, ignoring one that can't be read. Leave `chooseGame` in place for now: `server.js` still uses it.
- [ ] **Step 5: Run** `npm test`. Expected: all pass.
- [ ] **Step 6: Commit** "Start every installed game, each with its own file".

---

### Task 2: The table holds several games

**Files:** Modify `src/table.js`, `src/app.js` (only the call to `new Table`). Test `test/table.test.js`.

**Interfaces**
- Consumes: entries as `startGames` returns them (the table uses `id`, `name`, `definition`, `game`, `problem`).
- Produces:

```js
new Table({ games, store, now, first, previous = () => null })
  // first: id to choose when there is no saved table. previous: () => a saved table to take over, asked only if the store has none
table.choose(token, step, gameId)
table.notReady      // getter: the chosen game's ready(), or null if it can't run
table.view(viewer)  // also: gameId, games: [{ id, name, problem }] (problem null if it runs), problem (text or null)
```

A new stage in views, `'broken'`: the game being played can't run. `problem` is then the whole sentence, "Poker can’t run: it is not installed", and `game` is `null`.

- [ ] **Step 1: Change `setup()`** to build `games: [{ id: definition.id, name: definition.name, definition, game }]`, and accept `games` instead. Existing tests stay as they are and must keep passing.
- [ ] **Step 2: Write the failing tests.** `two(options)` is a setup with buzzer (at most 4) and counter (at most 3).

```js
test('any phone chooses the game in the lobby, and everybody sees it', …)
  // view(TV): gameId 'buzzer', games [{id:'buzzer',name:'Buzzer',problem:null},{id:'counter',…}]
  // ann chooses 'counter' → gameName 'Counter', maxPlayers 3, settings are counter's, the same players
  // refused: an unknown id; a stranger's token; an old step ('stale'); while playing
test('a game is not chosen for more people than it takes', …)      // four seated: 'Counter takes at most 3 players'; gameId unchanged
test('each game keeps its own settings', …)                         // counter goal '5' → buzzer → counter: still '5'; also after make()
test('a game that can’t run is listed and not chosen', …)          // { id:'bad', name:'Bad', problem:'a typo' }: refused 'Bad can’t run: a typo'
test('the first choice is the one asked for, else the first that runs', …)   // first: 'counter'; first: 'bad'; first: 'nowhere'; none
test('an old table is taken over, with its settings', …)           // previous: () => lastTable-shaped state, stage 'playing' → it carries on
                                                                    // and a store that holds the old shape itself is converted, for a single game
test('when the chosen game can’t run, another takes its place, unless it is being played', …)
  // lobby and over → stage 'lobby', gameId of the first that runs, players kept
  // playing → stage 'broken', problem text, canRemove false; act, resume, set, start, choose, remove refused; claim works
  // the same store with the game put right → 'playing' (or 'resume' after ten minutes) with the same game state
  // newGame while broken → 'lobby', with a game that runs
test('too many people for the game that took over: starting is refused', …)   // four seated, only counter runs: 'Counter takes at most 3 players'
```

- [ ] **Step 3: Run** `node --test test/table.test.js`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement.** The fallback when loading changes only memory; the next change saves it. `savedAt` stays what it was, so time away is still counted right. For a game that isn't installed at all, use its id as the name and "it is not installed" as the problem. In `app.js`, pass the single game as a list.
- [ ] **Step 5: Run** `npm test`. Expected: all pass.
- [ ] **Step 6: Commit** "The table can hold several games and choose between them".

---

### Task 3: The server runs them all

**Files:** Create `src/mark.js`, `test/mark.test.js`. Modify `src/app.js`, `src/server.js`, `src/games.js` (remove `chooseGame`), `src/public/load.js`, and the calls to it in `phone.js` and `tv.js`. `testing.js` needs no change. Test `test/app.test.js`, `test/server.test.js`.

**Interfaces**
- Consumes: Tasks 1 and 2.
- Produces:

```js
markOf(folders)   // sha-256, as hex, of every file's path within its folder and its content; order doesn't matter; skips node_modules and .git
createApp({ games, tableFile = ':memory:', previous, first, mark = '', publicUrl, random, now, log, readyEvery })
createApp({ definition, dataFile, gameOptions, … })    // one game, as now: the table uses that game's own store
```

- Socket request `choose { step, game }`. Every view carries `mark`.
- `loadGame(name, id, socket)` loads `/game/<id>/<name>.js` and `.css`.

- [ ] **Step 1: Write the failing tests.**

```js
// mark.test.js
test('the mark changes with a file’s content or name, and not with its date', …)

// app.test.js; twoGames() = startApp({ games: startGames(await findGames(...)) }) with buzzer and counter
test('people switch from one game to another and play both', …)   // play buzzer to the end, newGame, choose counter, start, count to 2, 'over'; same player ids
test('when one phone starts and another chooses, one counts', …)  // both with the same step: exactly one ok, the other { ok: false, reason: 'stale' }
test('each game has its own files', …)                            // /game/buzzer/phone.js and /game/counter/phone.js are 200 and differ; /game/phone.js and /game/buzzer/..%2fgame.js are 404
test('every view carries the mark', …)
test('closing closes every game', …)                              // each close() called once

// server.test.js
test('several games run without GAME, and the table has its own file', …)  // _table.sqlite, buzzer.sqlite and counter.sqlite exist
test('a half-played game survives the upgrade', …)   // put an old-shape table, stage 'playing', in buzzer.sqlite; start with both games, with GAME unset and with GAME=counter;
                                                     // a phone that says hello with the old token is in buzzer, playing
test('a broken game does not stop the others, and the log says why', …)
```

Change the paths in the existing `serves the pages` and `plays the installed game` tests to `/game/buzzer/…`.

- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `server.js`: find, start, log each problem; if none runs, close and show `createIdleApp(whyNoGame(games))`; otherwise `createApp` with `tableFile` `_table.sqlite`, `first: process.env.GAME`, `previous: () => lastTable(…)`, and `mark: markOf([src folder, ...game folders])`. Log it if `GAME` names a game that isn't there. Keep the word `Phones:` in the start line; the tests wait for it. In `app.js`, `readyTimer` watches `table.notReady`, and `close()` closes each game and store once.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** "The server runs every installed game".

---

### Task 4: The pages

**Files:** Create `src/public/host.js`, `src/public/refresh.js`, `test/host.test.js`, `test/refresh.test.js`. Modify `src/public/load.js`, `phone.js`, `tv.js`, `tv.html`, `phone.css`, `tv.css`.

**Interfaces**
- Consumes: views with `gameId`, `games`, `problem`, `mark`, and stage `'broken'`; the request `choose`.
- Produces:

```js
createHost({ open, left })
  // open: id => Promise<{ show(), hide(), render(view) }>, called once for each game. left(): called whenever a shown game goes
  // host.draw(view | null) → Promise<{ name } | null>; null as a view means no game is on now; a result of null means nothing was drawn
watchMark(reload)    // returns mark => boolean: true, after calling reload() once, if it differs from the first one seen
openGame({ page, id, socket, options, leaveWith })
  // in load.js, made from loadGame: mounts the game and returns { show, hide, render }. leaveWith: what hide() calls on the game, or nothing
```

- [ ] **Step 1: Write the failing tests.** The fake `open` records calls and lets the test decide when loading finishes.

```js
test('a game is opened once, hidden when it is left, and shown again', …)
test('going straight from one game to another leaves the first', …)            // draw(A), draw(B): A.hide and left() come before B.show
test('when games change while loading, only the last is drawn', …)             // draw(A), draw(B), draw(A), then both finish: B never rendered, A opened once, rendered with the last view
test('nothing is drawn when the lobby came back while loading', …)             // draw(A), draw(null), finish: no show, no render
test('draw says what the game called its screen', …)                           // { name: 'x' }
test('the page reloads once when the mark changes', …)                         // 'a','a' → false; 'b','b' → true, reload called once
```

- [ ] **Step 2: Run** `node --test test/host.test.js test/refresh.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement `host.js` and `refresh.js`.** Run again. Expected: PASS.
- [ ] **Step 4: `openGame` in `load.js`.** Three things here are easy to get wrong:
  - **The element.** Trivia styles `#game > .board`, so the element a game mounts in must itself be `#game`. Make a copy of the page's empty `#game` (`cloneNode(false)`) for each game; `show()` puts it in place of the present one with `replaceWith`, so only one is ever in the page. Look `#game` up each time.
  - **The styles.** Turn them off and on with `link.sheet.disabled`, not `link.disabled`, which makes a browser load the sheet again and draw without it meanwhile. Turn them on before the element is shown. A sheet that didn't load has no `sheet`.
  - **Leaving.** The TV calls the game's `render(null)`, as agreed in `making-a-game.md`. The phone doesn't: games don't expect it there.
- [ ] **Step 5: `tv.js` and `tv.html`.** Use the host. Check the mark before drawing. For stage `'broken'` add a layer `#broken` like `#welcome`: the heading is `view.problem`, and under it "Your game is kept. Put it right on the server, or start a new game on a phone."
- [ ] **Step 6: `phone.js` and `phone.css`.**
  - Use the host; `left` does `shake.when(null)` and clears the page's background. Only call `taps.showing` when `draw` returned something, and put the game's id in the name.
  - Lobby: if `view.games.length > 1`, a fieldset "Game" first among the settings, in the same look, with `aria-pressed` on the chosen one and `disabled` on those with a problem. Under it, one line for each of those: "Poker can’t run: a typo". Buttons wrap when there are many.
  - The lobby's screen is named `lobby <gameId>`, so that it is built again and taps wait when the game changes. Keep the scroll position when going from one lobby to another.
  - Stage `'broken'`: a screen with `view.problem` as the heading, "Your game is kept until you start a new one.", and **Start a new game**, which asks to confirm as it does now. Somebody who hasn't joined sees the problem as the heading of the join screen, and can still tap their name.
- [ ] **Step 7: Run** `npm test`. Expected: all pass.
- [ ] **Step 8: Commit** "Choose the game in the lobby".

---

### Task 5: Check it for real, and write it down

**Files:** Modify `README.md`, `docs/making-a-game.md`, `package.json` and `package-lock.json` (1.3.0). Fix what the checks find, each with a test where one is possible.

- [ ] **Step 1: Trivia's tests against this engine.** In a copy of `../trivia` in the scratchpad, replace `node_modules/tv-games` with a link to this folder and run `npm test`. Expected: all pass, with no change to trivia.
- [ ] **Step 2: In a browser,** with trivia, buzzer and counter copied into one temporary games folder and a temporary data folder. A TV page at 1920 × 1080 and two phone pages at 390 × 780, each in its own browser context. Check, with screenshots:
  - trivia → counter → trivia: nothing green in trivia or the lobby, trivia's board in its place, no errors in the console;
  - a phone and the TV offline while trivia ends and counter starts: they come back in counter, and a shake sends nothing;
  - sound on the TV still works after switching, without another key press;
  - the lobby with six people, three games and two settings on a 360 × 640 phone: everything can be reached;
  - a typing mistake put into counter while it is being played, then a restart: the broken screens; put right: the game carries on; broken again and dropped: the lobby;
  - a changed file and a restart: every page reloads once. A plain restart: none does.
- [ ] **Step 3: Documents.** README: several games, choosing in the lobby, `GAME` is only the first choice, `_table.sqlite`. `making-a-game.md`: what an id may contain; `root` is only in the page while the game is showing; styles apply only then; `test/games/counter` as a second example.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** "Several games: documents and version 1.3.0".
- [ ] **Step 6: Ask Greg** before merging to `main`, which publishes the image, and before deploying to play.gregandfroso.com. Remind him that the TV and any open phone pages need one refresh by hand the first time.
