import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const freePort = () => new Promise(ok => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function serve(env, check) {
  const dir = mkdtempSync(join(tmpdir(), 'server-')), port = await freePort(); mkdirSync(join(dir, 'none'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], { env: { ...process.env, PORT: port, DATA_DIR: join(dir, 'data'), GAMES_DIR: join(dir, 'none'), GAME: '', ...env } });
  const ended = new Promise(ok => child.on('exit', ok));
  try {
    await new Promise((ok, no) => { child.stdout.on('data', d => String(d).includes('Phones:') && ok()); ended.then(() => no(new Error('it stopped'))); });
    await check(async path => { const r = await fetch(`http://localhost:${port}${path}`); return [r.status, await r.text()]; }, dir);
    child.kill('SIGTERM');
    assert.equal(await ended, 0);
  } finally { child.kill('SIGKILL'); rmSync(dir, { recursive: true }); }
}

test('plays the installed game, with a data file of its own', () => serve({ GAMES_DIR: fileURLToPath(new URL('../examples/', import.meta.url)) }, async (get, dir) => {
  assert.equal((await get('/game/phone.js'))[0], 200);
  assert.ok(existsSync(join(dir, 'data', 'buzzer.sqlite')));
}));

test('without a game it still runs, and says so on every screen', () => serve({}, async get => {
  assert.deepEqual(await get('/healthz'), [200, 'ok']);
  for (const path of ['/', '/tv']) assert.match((await get(path))[1], /No game is installed yet/);
}));
