// Finds the installed games: every folder in the games folder that has a game.js.
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The version of the agreement between the engine and its games (docs/making-a-game.md). Goes up when old games would break. */
export const ENGINE = 1;
const NEEDED = ['name', 'credit', 'minPlayers', 'maxPlayers', 'settings', 'publicDir', 'create'];

/** Returns { id, definition } for each game, or { id, problem } when it can't run. */
export async function findGames(folder) {
  const names = existsSync(folder) ? readdirSync(folder).filter(name => existsSync(join(folder, name, 'game.js'))).sort() : [];
  return Promise.all(names.map(async id => {
    try {
      const { default: definition } = await import(pathToFileURL(resolve(folder, id, 'game.js')));
      const problem = whatIsWrong(definition, id);
      return problem ? { id, problem } : { id, definition };
    } catch (e) { return { id, problem: e.message }; }
  }));
}

function whatIsWrong(definition, folder) {
  if (!definition) return 'game.js has no default export';
  if (definition.engine !== ENGINE) return `it needs engine ${definition.engine}, and this is engine ${ENGINE}`;
  if (definition.id !== folder) return `its id is “${definition.id}”, but its folder is “${folder}”`;
  const missing = NEEDED.filter(key => definition[key] === undefined);
  return missing.length ? `it does not say: ${missing.join(', ')}` : null;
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
