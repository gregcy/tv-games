// The installed games: every folder in the games folder that has a game.js. Finds them, and starts all that can run.
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStore, upToDate } from './store.js';

/** The version of the agreement between the engine and its games (docs/making-a-game.md). Goes up when old games would break. */
export const ENGINE = 1;
const ID = /^[a-z0-9][a-z0-9-]*$/; // goes into addresses and file names; install-game has the same rule
const NEEDED = ['name', 'credit', 'minPlayers', 'maxPlayers', 'settings', 'publicDir', 'create'];

/** Returns { id, name, folder, definition } for each game, or { id, name, folder, problem } when it can't run. */
export async function findGames(games) {
  const names = existsSync(games) ? readdirSync(games).filter(name => existsSync(join(games, name, 'game.js'))).sort() : [];
  return Promise.all(names.map(async id => {
    const folder = resolve(games, id);
    try {
      const { default: definition } = await import(pathToFileURL(join(folder, 'game.js')));
      const problem = whatIsWrong(definition, id), name = definition?.name ?? id;
      return problem ? { id, name, folder, problem } : { id, name, folder, definition };
    } catch (e) { return { id, name: id, folder, problem: e.message }; }
  }));
}

function whatIsWrong(definition, folder) {
  if (!ID.test(folder)) return 'its folder’s name may only have small letters, numbers and dashes';
  if (!definition) return 'game.js has no default export';
  if (definition.engine !== ENGINE) return `it needs engine ${definition.engine}, and this is engine ${ENGINE}`;
  if (definition.id !== folder) return `its id is “${definition.id}”, but its folder is “${folder}”`;
  const missing = NEEDED.filter(key => definition[key] === undefined);
  return missing.length ? `it does not say: ${missing.join(', ')}` : null;
}

/** Starts every game that can run, each with its own file: adds `game` and `store`, or `problem` when that fails. */
export function startGames(found, { dataFile, random, now, log, gameOptions = {} }) {
  return found.map(entry => {
    if (entry.problem) return entry;
    let store;
    try {
      store = openStore(dataFile(entry.id));
      return { ...entry, store, game: entry.definition.create({ ...gameOptions, db: store.db, random, now, log }) };
    } catch (e) {
      store?.close();
      const { id, name, folder } = entry;
      return { id, name, folder, problem: e.message };
    }
  });
}

/** Before there were several games, the table was kept in the game's own file. This finds the one saved last, or null. */
export function lastTable(games, dataFile) {
  const tables = games.map(({ id, store }) => {
    const saved = store ? store.load() : loadFrom(dataFile(id));
    return saved && upToDate(saved, id);
  });
  return tables.filter(Boolean).sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

function loadFrom(file) {
  if (!existsSync(file)) return null;
  let store;
  try { store = openStore(file); return store.load(); } catch { return null; } finally { store?.close(); }
}

/** What the screens say when no game can run. */
export function whyNoGame(games) {
  const broken = games.find(g => g.problem);
  return broken ? `${broken.name} can’t run: ${broken.problem}` : 'No game is installed yet';
}

/** Which game to play: the one asked for, or the only one that can run. Otherwise a message for the screens. */
export function chooseGame(found, wanted) {
  const usable = found.filter(g => g.definition), broken = found.filter(g => g.problem);
  const why = g => ({ message: `“${g.id}” can’t run: ${g.problem}` });
  if (wanted) {
    const game = found.find(g => g.id === wanted);
    return !game ? { message: `There is no game called “${wanted}” here` } : game.problem ? why(game) : game;
  }
  if (usable.length === 1) return usable[0];
  if (usable.length) return { message: `Several games are installed: ${usable.map(g => g.id).join(', ')}. Set GAME to choose one` };
  return broken.length ? why(broken[0]) : { message: 'No game is installed yet' };
}
