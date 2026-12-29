# TV app

A small Android TV app that opens the TV page full screen, with sound, and keeps the screensaver away during a game. The design is in [docs/specs/2026-12-29-tv-app-design.md](../docs/specs/2026-12-29-tv-app-design.md).

## Build it

```bash
./build    # needs Docker; makes out/tv-games.apk
```

Building downloads Android's build tools and accepts Google's licence for them.

The first build makes a signing key in `~/.config/tv-games/`. **Keep a copy of that folder.** Without the key, a new version can't be installed over the old one.

## Install or update it

On the TV, turn on *Developer options* (press OK seven times on the build number in *About*), then *Network debugging* (or *USB debugging*). Then, from a computer with `adb`:

```bash
adb connect <TV's address>           # accept the question on the TV
adb install -r out/tv-games.apk
```

Tell it once where your server is. It remembers, also after an update:

```bash
adb shell am start -n io.github.gregcy.tvgames/.MainActivity --es address http://192.0.2.10:8200
```

After that it opens from the TV's home screen. You can turn debugging off again.
