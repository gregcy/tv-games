// Starts the server with the installed game. Settings come from the environment; see the README.
import { join } from 'node:path';
import { createApp } from './app.js';
import { createIdleApp } from './idle.js';
import { findGames, chooseGame, ENGINE } from './games.js';

const port = Number(process.env.PORT || 8200);
const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`;
const log = message => console.log(new Date().toISOString(), message);

const found = await findGames(process.env.GAMES_DIR || './games');
for (const { id, problem } of found) if (problem) log(`Game “${id}” can’t run: ${problem}`);
const { definition, message } = chooseGame(found, process.env.GAME);

const app = definition
  ? await createApp({ definition, dataFile: join(process.env.DATA_DIR || './data', `${definition.id}.sqlite`), publicUrl, random: Math.random, now: Date.now, log })
  : createIdleApp(message);
app.http.listen(port, () => log(`Engine ${ENGINE}. ${definition ? 'Playing ' + definition.name : message}. Phones: ${publicUrl}   TV: ${publicUrl}/tv`));

for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await app.close(); process.exit(0); });
