// Starts the server with the installed games. Settings come from the environment; see the README.
import { join } from 'node:path';
import { createApp } from './app.js';
import { createIdleApp } from './idle.js';
import { findGames, startGames, lastTable, whyNoGame, ENGINE } from './games.js';
import { markOf } from './mark.js';

const port = Number(process.env.PORT || 8200);
const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`;
const log = message => console.log(new Date().toISOString(), message);

const dataFile = id => join(process.env.DATA_DIR || './data', `${id}.sqlite`), first = process.env.GAME;

const games = startGames(await findGames(process.env.GAMES_DIR || './games'), { dataFile, random: Math.random, now: Date.now, log });
for (const { name, problem } of games) if (problem) log(`${name} can’t run: ${problem}`);
if (first && !games.some(g => g.id === first)) log(`There is no game called “${first}” here`);

const playable = games.filter(g => g.game);
const app = playable.length
  ? await createApp({ games, tableFile: dataFile('_table'), previous: () => lastTable(games, dataFile, log), first, // no game's id starts with _
    mark: markOf([import.meta.dirname, ...games.map(g => g.folder)]), publicUrl, random: Math.random, now: Date.now, log })
  : createIdleApp(whyNoGame(games));
app.http.listen(port, () => log(`Engine ${ENGINE}. ${playable.length ? 'Games: ' + playable.map(g => g.name).join(', ') : whyNoGame(games)}. Phones: ${publicUrl}   TV: ${publicUrl}/tv`));

for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await app.close(); process.exit(0); });
