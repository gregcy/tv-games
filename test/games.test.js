import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findGames, startGames, lastTable, whyNoGame } from '../src/games.js';
import { openStore } from '../src/store.js';

const good = (id, more = '') => `export default { engine: 1, id: '${id}', name: 'Game ${id}', credit: '', minPlayers: 2, maxPlayers: 2, settings: [], publicDir: new URL('./public/', import.meta.url), create() {} ${more} };`;
const RUNS = '({ ready: () => null, start() {}, act() {}, view() {}, isOver() {}, close() {} })';
async function found(folders) {
  const dir = mkdtempSync(join(tmpdir(), 'games-'));
  try {
    for (const [name, code] of Object.entries(folders)) { mkdirSync(join(dir, name)); if (code !== null) writeFileSync(join(dir, name, 'game.js'), code); }
    return await findGames(dir);
  } finally { rmSync(dir, { recursive: true }); }
}

/** Starts games with a data folder of their own, which `prepare` may fill first. */
async function started(folders, prepare, check) {
  const dir = mkdtempSync(join(tmpdir(), 'data-')), dataFile = id => join(dir, id + '.sqlite');
  let games = [];
  try {
    prepare(dataFile);
    games = startGames(await found(folders), { dataFile, random: Math.random, now: Date.now, log() {} });
    await check(games, dataFile);
  } finally { for (const g of games) g.store?.close(); rmSync(dir, { recursive: true }); }
}
function saveIn(file, table) { const store = openStore(file); store.save(table); store.close(); }

test('every folder with a game.js is a game, and others are ignored', async () => {
  const games = await found({ one: good('one'), notes: null, two: good('two') });
  assert.deepEqual(games.map(g => [g.id, g.name, g.problem]), [['one', 'Game one', undefined], ['two', 'Game two', undefined]]);
  assert.match(games[0].folder, /^\/.*\/one$/);
  assert.deepEqual(await findGames('/no/such/folder'), []);
});

test('a game that cannot run says why', async () => {
  const cases = {
    future: ["export default { engine: 2, id: 'future' }", 'it needs engine 2, and this is engine 1'],
    broken: ['throw new Error("a typo")', 'a typo'],
    other: [good('name'), 'its id is “name”, but its folder is “other”'],
    empty: ['export const x = 1', 'game.js has no default export'],
    half: ["export default { engine: 1, id: 'half', name: 'Half' }", 'it does not say: credit, minPlayers, maxPlayers, settings, publicDir, create']
  };
  for (const [id, [code, why]] of Object.entries(cases)) assert.equal((await found({ [id]: code }))[0].problem, why);
  assert.deepEqual([(await found({ half: cases.half[0] }))[0].name, (await found({ broken: cases.broken[0] }))[0].name], ['Half', 'broken']);
});

test('an id must be fit for an address', async () => {
  const [game] = await found({ 'My Game': good('My Game') });
  assert.equal(game.problem, 'its folder’s name may only have small letters, numbers and dashes');
});

test('a game that fails to start, or has a damaged file, does not stop another', () => started(
  { one: good('one').replace('create() {}', 'create: () => ' + RUNS), two: good('two').replace('create() {}', 'create() { throw new Error("no disk"); }'), three: good('three').replace('create() {}', 'create: () => ' + RUNS), four: 'throw new Error("a typo")' },
  dataFile => writeFileSync(dataFile('three'), 'not a database'.repeat(100)),
  games => {
    assert.deepEqual(games.map(g => [g.id, Boolean(g.game)]), [['four', false], ['one', true], ['three', false], ['two', false]]);
    assert.deepEqual([games[0].problem, games[3].problem, games[3].name], ['a typo', 'no disk', 'Game two']);
    assert.ok(games[2].problem);
  }));

test('the table saved last is taken over, whichever game it was in', () => started(
  { one: good('one').replace('create() {}', 'create: () => ' + RUNS), two: 'throw new Error("a typo")', three: 'throw new Error("a typo")', four: 'throw new Error("a typo")' },
  dataFile => {
    saveIn(dataFile('one'), { step: 3, stage: 'lobby', players: [], savedAt: 5 });
    saveIn(dataFile('two'), { step: 8, stage: 'playing', players: [], settings: { length: 'short' }, savedAt: 9 });
    writeFileSync(dataFile('four'), 'not a database'.repeat(100));
  },
  (games, dataFile) => {
    const table = lastTable(games, dataFile);
    assert.deepEqual([table.gameId, table.savedAt, table.step, table.settings], ['two', 9, 8, { two: { length: 'short' } }]);
    assert.deepEqual(lastTable(games.filter(g => g.id === 'one'), dataFile).settings, { one: {} });
    assert.equal(lastTable(games.filter(g => g.id === 'three'), dataFile), null);
    assert.ok(!existsSync(dataFile('three')));
  }));

test('why there is no game to play', () => {
  assert.equal(whyNoGame([]), 'No game is installed yet');
  assert.equal(whyNoGame([{ id: 'one', name: 'One', problem: 'a typo' }]), 'One can’t run: a typo');
});

const withCreate = (id, create) => good(id).replace('create() {}', create);

test('a mistake in a game is noticed when it starts, and does not stop another', () => started({
  a: withCreate('a', 'create() {}'), b: withCreate('b', `create: () => ({ ...${RUNS}, view: undefined })`),
  c: withCreate('c', 'create: () => ' + RUNS).replace("new URL('./public/', import.meta.url)", "'./public/'"),
  d: withCreate('d', `create: () => ({ ...${RUNS}, ready() { throw new Error('database disk image is malformed'); } })`),
  e: withCreate('e', 'create() { throw new Error(); }'), f: withCreate('f', 'create: () => ' + RUNS)
}, () => {}, games => {
  assert.deepEqual(games.map(g => Boolean(g.game)), [false, false, false, false, false, true]);
  assert.equal(games[0].problem, 'create() does not return: ready, start, act, view, isOver, close');
  assert.equal(games[1].problem, 'create() does not return: view');
  assert.equal(games[3].problem, 'database disk image is malformed');
  for (const g of games.slice(0, 5)) assert.ok(g.problem);
}));

test('an old table that can’t be read is logged and passed over', () => started({ one: withCreate('one', 'create: () => ' + RUNS), two: withCreate('two', 'create: () => ' + RUNS) }, dataFile => {
  saveIn(dataFile('two'), { step: 1, stage: 'lobby', players: [], savedAt: 1 });
  const store = openStore(dataFile('one')); store.db.exec("INSERT INTO saved VALUES (1, 'not json')"); store.close();
}, (games, dataFile) => {
  const log = [];
  assert.equal(lastTable(games, dataFile, m => log.push(m)).gameId, 'two');
  assert.match(log.join(), /one/);
}));
