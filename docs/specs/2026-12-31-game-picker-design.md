# Choosing a game in the lobby: design

**Status:** approved by Greg, 2027-01-01. Comes before [poker](../../../poker/docs/specs/2026-12-31-poker-design.md), which is the reason for it.

**Why:** the server plays one game, named in `GAME`. With a second game, changing over would mean editing that setting and restarting in the middle of an evening.

**Approaches**

1. **Choose in the lobby (chosen by Greg).** Everybody stays joined and at the same address. The engine has to hold several games.
2. A server for each game. No engine work, but the TV, the phones and the TV app have to open a different address for each game.
3. Edit `GAME` and restart. Nothing to build, but only Greg can do it.

## What people see

- **Phones, in the lobby:** "Game" with a button for each installed game, above that game's settings. Any phone can change it and everybody sees it at once, as with settings. With one game installed nothing is shown, as now.
- **TV, in the lobby:** the heading is the chosen game's name.
- **During a game** it can't be changed. Menu, "Start a new game" ends it, as now, and goes back to the lobby with the same players, where you can choose another. A half-played game is not kept for later (Greg agreed).
- A game that takes fewer players than have joined refuses: "Trivia takes at most 6 players". One that needs more can be chosen; the lobby then waits for them, as it does now.
- **A game that can't run** is in the list too, greyed out, with the reason under it. It can't be chosen.
- **If the game being played can't run any more,** because it broke or was deleted, every screen says so and why. The saved game is kept, so putting the game right and restarting brings it back. A phone that has joined can also tap **Start a new game**, which drops it and goes to the lobby.
- The choice and each game's settings are remembered, also after a restart.

## How it works

**On the server**

- **All games that can run are started together.** Each has its own `<id>.sqlite`, as now, so trivia keeps topping up its questions while poker is played.
- **The table gets a file of its own,** `_table.sqlite`. It holds the players, the chosen game, each game's settings, and the game being played.
- **Upgrading loses nothing.** If `_table.sqlite` has no table yet, the engine looks in the file of every installed game and takes the table that was saved last. Its settings become that game's. This doesn't depend on `GAME`.
- **`GAME` becomes optional:** the game chosen when there is no saved table at all. Without it, or if it can't run, the first by name that can. After that the lobby decides.
- **A broken game doesn't stop the others.** That includes one whose `create()` fails. If the chosen game is broken and nobody is in the middle of it (the lobby, or a game that is over), the first that works is chosen and the table is in the lobby. With no game that can run, the server shows a message, as now.
- **Ids are checked by the server too,** with the rule `install-game` has (small letters, numbers and dashes), because they now go into addresses and file names.
- **Each game's files are at `/game/<id>/`,** so that a browser never mixes up two games' `phone.js`.

**On the pages**

- **Each game has an element of its own** to mount in, and only the chosen game's styles apply. Games style plain names such as `.board`, which would otherwise spill into each other. Choosing a game doesn't reload the page, because a TV browser would then want a key press again before it plays sound.
- **Leaving a game is noticed by the game's id, not by seeing the lobby.** A phone or TV that was asleep may go straight from one game into the next. Whenever the id changes: the old TV screen gets `render(null)`, a shake means nothing, and the page's background is reset.
- **After loading a game's files the page looks again** at which game is chosen, and draws only if it is still that one.
- **The phone's lobby is built again when the game changes,** because the settings differ. It counts as a new screen, so a double tap can't hit a button that has just appeared.
- **Pages refresh themselves after an update.** Every view carries a mark made from the engine's and the games' files. When a page sees a different mark from the one it started with, it reloads. A restart without changes reloads nothing. Pages that are open when this first goes live don't know this yet and need one refresh by hand, the TV included.

**The agreement with games does not change** and `ENGINE` stays 1. `createApp` and `startApp` can still be given one `definition` and one `dataFile`; the table then stays in that file, as now. Trivia's tests and its offline player rely on that.

## Checking it

- **Table:** choosing only in the lobby, too many players, late taps, settings kept per game, restart, a broken game that is chosen, over, or being played, and dropping one.
- **Upgrading:** a half-played game in an old file carries on, with and without `GAME`, and with a second game installed at the same time.
- **Over real connections:** switch from one game to another and play both. The second small game is in `test/`, not in `examples/`.
- **In a browser:** trivia, then the test game, then trivia, looking for styles that stay behind, a shake that still counts, and sound that still works. The same with a phone and a TV that were offline during the switch. A changed file reloads the pages, and a plain restart doesn't.
- **Trivia's own tests** against this engine.

## Also

`README.md` and `docs/making-a-game.md` are updated. In the home-network repo `GAME=trivia` can go, but may stay.

**Not included:** keeping a half-played game while playing another, and choosing from the TV remote.

**Agreed with Greg on 2026-12-31:** a way out when a saved game can't run, broken games shown in the lobby, pages that refresh after an update, and not keeping half-played games.
