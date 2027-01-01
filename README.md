# TV games

A small server for games on the TV with phones as controllers, for a home network. It looks after everything that isn't the game itself: joining with a QR code, reconnecting, saving after every move, the lobby and its settings, and sound.

It comes without games. A game is a folder that you copy into the `games` folder. With several installed, any phone chooses which one to play, in the lobby.

## Run it

```bash
docker run -d --name tv-games -p 8200:8200 \
  -e PUBLIC_URL=http://192.0.2.10:8200 \
  -v ./data:/data -v ./games:/games:ro \
  ghcr.io/gregcy/tv-games:latest
```

The container runs as user 1000, so `data` must be writable for that user. Without Docker you need Node 24: `npm install`, then `npm start`.

- **TV:** open `<PUBLIC_URL>/tv`.
  On an Android TV there is also a small [app](tv-app/README.md) that opens it full screen and keeps the screensaver away.
- **Phones:** scan the code on the TV, or open `PUBLIC_URL`.

| Setting | Default | Meaning |
|---|---|---|
| `PUBLIC_URL` | `http://localhost:<PORT>` | The address phones use; it goes into the QR code |
| `GAME` | the first by name | The game that is chosen at the very first start. After that the lobby decides |
| `GAMES_DIR` | `./games`, in Docker `/games` | Where the games are |
| `DATA_DIR` | `./data`, in Docker `/data` | Where each game's `<id>.sqlite` is kept, and `_table.sqlite` with the players and the game being played |
| `PORT` | `8200` | Port to listen on |

There is no login: anyone who can reach the address can play. Keep it on your own network.

## Install a game

```bash
./install-game path/to/a-game server:/path/to/games tv-games
```

This copies the folder over SSH and restarts the container called `tv-games`. Run it again to update the game; saved games stay, and open pages reload by themselves. A game that can't run is shown in the lobby with the reason, and doesn't stop the others. To try it with the example, use `examples/buzzer`.

**A game is a program that runs on your server.** Only install ones you trust.

## Make a game

See [docs/making-a-game.md](docs/making-a-game.md). `examples/buzzer/` is a complete game in about 40 lines.

## Test it

```bash
npm test
GAMES_DIR=examples npm start   # play the example
```

## Licence

The code is under the [MIT licence](LICENSE). The fonts have their own: Alegreya and Alegreya Sans by Juan Pablo del Peral, SIL Open Font License 1.1 (the licences are next to the fonts).
