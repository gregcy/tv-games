# TV app: design

**Status:** approved, 2026-12-29

A small Android TV app that opens the TV page of a tv-games server. A TV browser gets three things wrong: the screensaver interrupts a game, sound waits for a button press, and opening the page takes several steps.

**Goals**

- Opens from the TV's home screen, straight to `<address>/tv`, full screen, with sound.
- No screensaver during a game. After 30 minutes without a move it may start again, so that a forgotten game doesn't stay on the screen all night.
- If the server can't be reached, it says so and keeps trying.
- Back closes it. The remote's other buttons go to the page.

**Not goals:** the Play Store, choosing between servers, phones, anything that knows about a particular game.

**Approaches:** a ready-made kiosk browser needs no building, but is somebody else's app, with settings to work around, and may not suit a remote. Chosen: our own app around Android's web view. The game stays a web page, so the app rarely changes.

**How**

- One activity in plain Java, without libraries, built by `tv-app/build` in a container with Android's own tools. No Gradle: there is nothing for it to manage.
- The address is given once over `adb` and remembered, so it is in no repository.
- The page calls `TvApp.moved()` when the game has moved on. The app then keeps the screen on for 30 minutes. A press on the remote counts too.
- Leaving the app unloads the page, so it makes no sound and holds no connection. Coming back loads it again; the game is on the server.
- Updates must be signed with the same key. It is made on the first build and kept outside the repository, in `~/.config/tv-games/`.
