import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import buzzer from '../examples/buzzer/game.js';
import counter from './games/counter/game.js';
import { startGames } from '../src/games.js';
import { startApp, screen, twoPlayers, until } from '../testing.js';

const withApp = (name, fn, options = { definition: buzzer }) => test(name, async () => {
  const app = await startApp(options);
  try { await fn(app); } finally { await app.close(); }
});

withApp('two phones and a TV play to the end', async app => {
  const { tv, ben, ann } = await twoPlayers(app);
  for (let i = 0; i < 3; i++) { const { step } = ben.view; assert.deepEqual(await ben.act({ type: 'buzz' }), { ok: true }); await Promise.all([tv, ben, ann].map(s => s.at(step + 1))); }
  for (const s of [tv, ben, ann]) { assert.equal(s.view.stage, 'over'); assert.equal(s.view.game.scores[ben.id], 3); }
  assert.deepEqual([ben.view.you.name, ann.view.you.name, tv.view.you], ['Ben', 'Ann', null]);
});

withApp('the TV gets the address and a QR code, the phones do not', async app => {
  const tv = await screen(app.url, 'tv'), phone = await screen(app.url, 'phone');
  assert.equal(tv.view.joinUrl, 'http://tv.test');
  assert.match(tv.view.qr, /^<svg/);
  assert.equal(phone.view.qr, undefined);
});

withApp('when both tap at once, one counts', async app => {
  const { tv, ben, ann } = await twoPlayers(app), { step } = ben.view;
  const replies = await Promise.all([ben.act({ type: 'buzz' }, step), ann.act({ type: 'buzz' }, step), ben.act({ type: 'buzz' }, step)]);
  assert.deepEqual(replies.map(r => r.ok).sort(), [false, false, true]);
  assert.ok(replies.filter(r => !r.ok).every(r => r.reason === 'stale'));
  await tv.at(step + 1);
  assert.equal(Object.values(tv.view.game.scores).reduce((a, b) => a + b), 1);
});

withApp('a phone with an unknown token gets the lobby, not an error', async app => {
  const phone = await screen(app.url, 'phone', 'from-an-old-game');
  assert.deepEqual([phone.view.stage, phone.view.you], ['lobby', null]);
});

withApp('a third phone can only take over a name whose phone has gone', async app => {
  const { ben } = await twoPlayers(app), third = await screen(app.url, 'phone');
  assert.equal((await third.ask('join', { name: 'Cy' })).ok, false);
  assert.equal((await third.ask('claim', { playerId: ben.id })).reason, "Ben's phone is still connected");
  ben.close();
  await until(() => third.view.players.find(p => p.id === ben.id).connected === false, 'Ben to be shown as away');
  await third.must('claim', { playerId: ben.id });
  await until(() => third.view.you?.name === 'Ben');
  assert.equal(third.view.you.connected, true);
  const old = await screen(app.url, 'phone', ben.token);
  assert.equal(old.view.you, null);
}, { definition: { ...buzzer, maxPlayers: 2 } });

withApp('a dropped phone comes back to the current state', async app => {
  const { ben, ann } = await twoPlayers(app);
  ben.close();
  await until(() => ann.view.players.some(p => !p.connected), 'the drop to be noticed');
  assert.equal((await ann.act({ type: 'buzz' })).ok, true);
  const back = await screen(app.url, 'phone', ben.token);
  assert.deepEqual([back.view.you.name, back.view.game.scores[ann.id]], ['Ben', 1]);
});

withApp('closing one of two tabs leaves the player connected', async app => {
  const { ben, ann } = await twoPlayers(app), tab = await screen(app.url, 'phone', ben.token);
  tab.close();
  await new Promise(r => setTimeout(r, 60));
  assert.ok(ann.view.players.every(p => p.connected));
});

withApp('leaving the lobby frees the place', async app => {
  const phone = await screen(app.url, 'phone');
  await phone.must('join', { name: 'Ben' });
  await phone.must('leave');
  await until(() => phone.view.players.length === 0 && phone.view.you === null, 'the seat to be free');
});

withApp('nonsense does not stop the server', async app => {
  const { ben, ann } = await twoPlayers(app);
  for (const name of ['hello', 'join', 'claim', 'start', 'act', 'resume', 'newGame', 'remove'])
    for (const data of [null, 'text', 7, [], {}, { step: -1, action: null }, { name: {} }, { role: 'cat' }])
      assert.equal((await ann.ask(name, data)).ok, false, name + JSON.stringify(data));
  assert.equal((await ann.act(null)).ok, false);
  ann.socket.emit('act'); ann.socket.emit('act', { step: 1 }); ann.socket.emit('no-such-thing', 1); // nobody waiting for the answer
  ann.socket.emit('join', { name: 'x'.repeat(1_000_000) });
  await until(() => ann.socket.disconnected, 'the oversized message to be cut off');
  assert.equal((await ben.act({ type: 'buzz' })).ok, true);
});

test('a bug in a game is logged, and the phone gets a plain message', async () => {
  const log = [], app = await startApp({ definition: buzzer, log: m => log.push(String(m)) });
  try {
    const { ben } = await twoPlayers(app), before = ben.view.step;
    assert.deepEqual(await ben.act({ type: 'crash' }), { ok: false, reason: 'Something went wrong. Try again.' });
    assert.match(log.join(), /a bug/);
    assert.equal(ben.view.step, before);
  } finally { await app.close(); }
});

test('the lobby hears when the game becomes ready', async () => {
  let reason = 'Loading';
  const definition = { ...buzzer, create: () => ({ ...buzzer.create(), ready: () => reason }) };
  const app = await startApp({ definition, readyEvery: 10 });
  try {
    const phone = await screen(app.url, 'phone');
    assert.equal(phone.view.notReady, 'Loading');
    reason = null;
    await until(() => phone.view.notReady === null, 'the news');
  } finally { await app.close(); }
});

withApp('serves the pages', async app => {
  const get = async path => { const r = await fetch(app.url + path); return [r.status, r.headers.get('content-type'), await r.text()]; };
  assert.deepEqual((await get('/healthz')).slice(0, 3), [200, 'text/plain; charset=utf-8', 'ok']);
  for (const path of ['/', '/tv', '/base/phone.js', '/base/tv.js', '/base/base.css', '/game/buzzer/phone.js', '/game/buzzer/tv.js']) assert.equal((await get(path))[0], 200, path);
  for (const path of ['/base/../app.js', '/base/%2e%2e/app.js', '/game/phone.js', '/game/buzzer/..%2fgame.js', '/game/buzzer/../../game.js', '/game/counter/phone.js', '/nothing']) assert.equal((await get(path))[0], 404, path);
});

withApp('a removed phone goes back to the join screen, the others play on', async app => {
  const { tv, ben, ann } = await (async () => {
    const [tv, ben, ann, cy] = [await screen(app.url, 'tv'), await screen(app.url, 'phone'), await screen(app.url, 'phone'), await screen(app.url, 'phone')];
    for (const [s, name] of [[ben, 'Ben'], [ann, 'Ann'], [cy, 'Cy']]) s.id = (await s.must('join', { name })).playerId;
    await until(() => ben.view.players.length === 3); await ben.must('start', { step: ben.view.step });
    await until(() => ann.view.stage === 'playing' && cy.view.stage === 'playing' && ben.view.stage === 'playing');
    await ann.must('remove', { step: ann.view.step, playerId: cy.id });
    await until(() => cy.view.you === null, 'the removed phone to hear of it');
    return { tv, ben, ann };
  })();
  await until(() => ben.view.players.length === 2 && tv.view.players.length === 2);
  assert.equal((await ben.act({ type: 'buzz' })).ok, true);
});

test('a game survives a restart, and the phones are recognised', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'app-')), options = { definition: buzzer, dataFile: join(dir, 'game.sqlite') };
  let app = await startApp(options);
  try {
    const { ben, ann } = await twoPlayers(app);
    await ben.act({ type: 'buzz' }); await ann.at(ben.view.step);
    const before = ben.view.game;
    await app.close();
    app = await startApp(options);
    const back = await screen(app.url, 'phone', ben.token);
    assert.deepEqual([back.view.you.name, back.view.stage, back.view.game], ['Ben', 'playing', before]);
  } finally { await app.close(); rmSync(dir, { recursive: true }); }
});

// ---------- several games ----------

const twoGames = options => startApp({ games: startGames([buzzer, counter].map(definition => ({ id: definition.id, name: definition.name, definition })), { dataFile: () => ':memory:' }), ...options });

test('people switch from one game to another and play both', async () => {
  const app = await twoGames();
  try {
    const { tv, ben, ann } = await twoPlayers(app), all = [tv, ben, ann], ids = ben.view.players.map(p => p.id);
    const together = async (who, name, data) => { const { step } = who.view; await who.must(name, { step, ...data }); await Promise.all(all.map(s => s.at(step + 1))); };
    for (let i = 0; i < 3; i++) await together(ben, 'act', { action: { type: 'buzz' } });
    assert.equal(tv.view.stage, 'over');
    await together(ann, 'newGame');
    await together(ann, 'choose', { game: 'counter' });
    assert.deepEqual(all.map(s => s.view.gameName), ['Counter', 'Counter', 'Counter']);
    await together(ben, 'start');
    for (const who of [ben, ann]) await together(who, 'act', { action: { type: 'count' } });
    assert.deepEqual([tv.view.stage, tv.view.game.count, tv.view.players.map(p => p.id)], ['over', 2, ids]);
  } finally { await app.close(); }
});

test('when one phone starts and another chooses, one counts', async () => {
  const app = await twoGames();
  try {
    const ben = await screen(app.url, 'phone'), ann = await screen(app.url, 'phone');
    await ben.must('join', { name: 'Ben' }); await ann.must('join', { name: 'Ann' });
    await until(() => ben.view.players.length === 2); const { step } = ben.view;
    const replies = await Promise.all([ben.ask('start', { step }), ann.ask('choose', { step, game: 'counter' })]);
    assert.equal(replies.filter(r => r.ok).length, 1);
    assert.equal(replies.find(r => !r.ok).reason, 'stale');
  } finally { await app.close(); }
});

test('each game has its own files', async () => {
  const app = await twoGames();
  try {
    const [a, b] = await Promise.all(['buzzer', 'counter'].map(async id => { const r = await fetch(`${app.url}/game/${id}/phone.js`); assert.equal(r.status, 200); return r.text(); }));
    assert.notEqual(a, b);
  } finally { await app.close(); }
});

test('every view carries the mark', async () => {
  const app = await twoGames({ mark: 'abc' });
  try { for (const role of ['tv', 'phone']) assert.equal((await screen(app.url, role)).view.mark, 'abc'); } finally { await app.close(); }
});

test('closing closes every game, once', async () => {
  const closed = [], noisy = d => ({ ...d, create: () => ({ ...d.create(), close: () => closed.push(d.id) }) });
  const games = startGames([buzzer, counter].map(d => ({ id: d.id, name: d.name, definition: noisy(d) })), { dataFile: () => ':memory:' });
  const app = await startApp({ games });
  await app.close(); await app.close();
  assert.deepEqual(closed.sort(), ['buzzer', 'counter']);
  for (const { store } of games) assert.throws(() => store.load());
});
