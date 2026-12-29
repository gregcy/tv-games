import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findGames, chooseGame } from '../src/games.js';

const good = (id, more = '') => `export default { engine: 1, id: '${id}', name: 'Game ${id}', credit: '', minPlayers: 2, maxPlayers: 2, settings: [], publicDir: new URL('./public/', import.meta.url), create() {} ${more} };`;
async function found(folders) {
  const dir = mkdtempSync(join(tmpdir(), 'games-'));
  try {
    for (const [name, code] of Object.entries(folders)) { mkdirSync(join(dir, name)); if (code !== null) writeFileSync(join(dir, name, 'game.js'), code); }
    return await findGames(dir);
  } finally { rmSync(dir, { recursive: true }); }
}

test('the only game is played, and other folders are ignored', async () => {
  const games = await found({ one: good('one'), notes: null });
  assert.equal(games.length, 1);
  assert.equal(chooseGame(games).definition.name, 'Game one');
});

test('without a game there is a message instead', async () => {
  assert.equal(chooseGame(await found({})).message, 'No game is installed yet');
  assert.equal(chooseGame(await findGames('/no/such/folder')).message, 'No game is installed yet');
});

test('with several games, GAME chooses', async () => {
  const games = await found({ one: good('one'), two: good('two') });
  assert.equal(chooseGame(games).message, 'Several games are installed: one, two. Set GAME to choose one');
  assert.equal(chooseGame(games, 'two').definition.id, 'two');
  assert.equal(chooseGame(games, 'three').message, 'There is no game called “three” here');
});

test('a game that cannot run says why, and does not stop another', async () => {
  const cases = {
    future: ["export default { engine: 2, id: 'future' }", 'it needs engine 2, and this is engine 1'],
    broken: ['throw new Error("a typo")', 'a typo'],
    other: [good('name'), 'its id is “name”, but its folder is “other”'],
    empty: ['export const x = 1', 'game.js has no default export'],
    half: ["export default { engine: 1, id: 'half', name: 'Half' }", 'it does not say: credit, minPlayers, maxPlayers, settings, publicDir, create']
  };
  for (const [id, [code, why]] of Object.entries(cases)) assert.equal(chooseGame(await found({ [id]: code })).message, `“${id}” can’t run: ${why}`);
  assert.equal(chooseGame(await found({ broken: cases.broken[0], one: good('one') })).definition.id, 'one');
});
