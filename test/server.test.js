import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync, existsSync, mkdirSync, cpSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.js';
import { screen } from '../testing.js';

const freePort = () => new Promise(ok => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function serve(env, check, prepare = () => ({})) {
  const dir = mkdtempSync(join(tmpdir(), 'server-')), port = await freePort(); mkdirSync(join(dir, 'none'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], { env: { ...process.env, PORT: port, DATA_DIR: join(dir, 'data'), GAMES_DIR: join(dir, 'none'), GAME: '', ...env, ...prepare(dir) } });
  let log = ''; for (const out of [child.stdout, child.stderr]) out.on('data', d => { log += d; });
  const ended = new Promise(ok => child.on('exit', ok));
  try {
    await new Promise((ok, no) => { child.stdout.on('data', d => String(d).includes('Phones:') && ok()); ended.then(() => no(new Error('it stopped'))); });
    await check(async path => { const r = await fetch(`http://localhost:${port}${path}`); return [r.status, await r.text()]; }, dir, { url: `http://localhost:${port}`, log: () => log });
    child.kill('SIGTERM');
    assert.equal(await ended, 0);
  } finally { child.kill('SIGKILL'); rmSync(dir, { recursive: true }); }
}

test('plays the installed game, with a data file of its own', () => serve({ GAMES_DIR: fileURLToPath(new URL('../examples/', import.meta.url)) }, async (get, dir) => {
  assert.equal((await get('/game/buzzer/phone.js'))[0], 200);
  assert.ok(existsSync(join(dir, 'data', 'buzzer.sqlite')));
}));

test('without a game it still runs, and says so on every screen', () => serve({}, async get => {
  assert.deepEqual(await get('/healthz'), [200, 'ok']);
  for (const path of ['/', '/tv']) assert.match((await get(path))[1], /No game is installed yet/);
}));

const here = path => fileURLToPath(new URL(path, import.meta.url));
/** A games folder with buzzer and counter, and anything else `more` puts there. */
const bothGames = (more = () => {}) => dir => {
  cpSync(here('../examples/buzzer'), join(dir, 'games', 'buzzer'), { recursive: true }); cpSync(here('./games/counter'), join(dir, 'games', 'counter'), { recursive: true });
  more(dir);
  return { GAMES_DIR: join(dir, 'games') };
};

test('several games run without GAME, and the table has its own file', () => serve({}, async (get, dir, { url }) => {
  for (const id of ['buzzer', 'counter']) assert.equal((await get(`/game/${id}/tv.js`))[0], 200);
  for (const file of ['_table', 'buzzer', 'counter']) assert.ok(existsSync(join(dir, 'data', file + '.sqlite')), file);
  const tv = await screen(url, 'tv');
  assert.match(tv.view.mark, /^[0-9a-f]{64}$/);
  assert.equal(tv.view.gameId, 'buzzer');
  tv.close();
}, bothGames()));

test('a half-played game survives the upgrade', async () => {
  const old = { step: 7, stage: 'playing', asking: false, players: [{ id: 'b', name: 'Ben', colour: 0, token: 'ben' }, { id: 'a', name: 'Ann', colour: 1, token: 'ann' }], game: { scores: { b: 2, a: 1 } }, savedAt: Date.now() };
  for (const GAME of ['', 'counter']) await serve({ GAME }, async (get, dir, { url }) => {
    const ben = await screen(url, 'phone', 'ben');
    assert.deepEqual([ben.view.you.name, ben.view.gameId, ben.view.stage, ben.view.game.scores], ['Ben', 'buzzer', 'playing', { b: 2, a: 1 }]);
    ben.close();
  }, bothGames(dir => { const store = openStore(join(dir, 'data', 'buzzer.sqlite')); store.save(old); store.close(); }));
});

test('a broken game does not stop the others, and the log says why', () => serve({ GAME: 'nowhere' }, async (get, dir, { url, log }) => {
  const tv = await screen(url, 'tv');
  assert.deepEqual([tv.view.gameId, tv.view.games[0]], ['buzzer', { id: 'bad', name: 'bad', problem: 'a typo' }]);
  assert.match(log(), /bad can’t run: a typo/);
  assert.match(log(), /There is no game called “nowhere” here/);
  tv.close();
}, bothGames(dir => { mkdirSync(join(dir, 'games', 'bad')); writeFileSync(join(dir, 'games', 'bad', 'game.js'), 'throw new Error("a typo")'); })));

test('when no game can run, the screens say why', () => serve({}, async get => {
  assert.match((await get('/tv'))[1], /bad can’t run: a typo/);
}, dir => { mkdirSync(join(dir, 'games', 'bad'), { recursive: true }); writeFileSync(join(dir, 'games', 'bad', 'game.js'), 'throw new Error("a typo")'); return { GAMES_DIR: join(dir, 'games') }; }));

test('a data file damaged further on stops neither the server nor the other games', () => serve({ GAME: 'buzzer' }, async (get, dir, { url }) => {
  const tv = await screen(url, 'tv');
  assert.deepEqual([tv.view.gameId, tv.view.games.find(g => g.id === 'buzzer').problem], ['counter', 'the disk is damaged']);
  tv.close();
}, bothGames(dir => {
  const file = join(dir, 'games', 'buzzer', 'game.js');
  writeFileSync(file, readFileSync(file, 'utf8').replace('ready: () => notReady', "ready() { throw new Error('the disk is damaged'); }"));
})));
