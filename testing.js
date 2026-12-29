// Helpers for testing a game over real connections. Games may import this file; it needs socket.io-client.
import { io } from 'socket.io-client';
import { createApp } from './src/app.js';

export async function until(check, what = 'something', ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 5))) { const x = check(); if (x) return x; }
  throw new Error('Waited too long for ' + (typeof what === 'function' ? what() : what));
}

export async function startApp(options) {
  const app = await createApp({ dataFile: ':memory:', publicUrl: 'http://tv.test', random: Math.random, now: Date.now, log() {}, ...options });
  await new Promise(r => app.http.listen(0, '127.0.0.1', r));
  return { ...app, url: 'http://127.0.0.1:' + app.http.address().port };
}

/** A screen that remembers everything it was sent. */
export async function screen(url, role, token) {
  const socket = io(url, { transports: ['websocket'], reconnection: false, forceNew: true });
  const me = {
    socket, views: [], token, get view() { return me.views.at(-1); },
    ask: (name, data) => socket.timeout(2000).emitWithAck(name, data),
    async must(name, data) { const r = await me.ask(name, data); if (!r.ok) throw new Error(`${name}: ${r.reason}`); if (r.token) me.token = r.token; return r; },
    act: (action, step = me.view.step) => me.ask('act', { step, action }),
    at: step => until(() => me.view?.step >= step, 'step ' + step),
    close: () => socket.close()
  };
  socket.on('view', v => me.views.push(v));
  await new Promise((yes, no) => { socket.once('connect', yes); socket.once('connect_error', no); });
  await me.must('hello', { role, token });
  await until(() => me.view, 'the first view');
  return me;
}

export async function twoPlayers(app) {
  const tv = await screen(app.url, 'tv'), ben = await screen(app.url, 'phone'), ann = await screen(app.url, 'phone');
  ben.id = (await ben.must('join', { name: 'Ben' })).playerId;
  ann.id = (await ann.must('join', { name: 'Ann' })).playerId;
  await until(() => ben.view.players.length === 2 && ann.view.you, 'both to be seated');
  await ben.must('start', { step: ben.view.step });
  await until(() => [tv, ben, ann].every(s => s.view.stage === 'playing'), 'the game to start');
  return { tv, ben, ann };
}
