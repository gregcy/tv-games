// The web server: serves the pages, keeps the screens connected, and passes what they ask to the table.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { openStore } from './store.js';
import { Table } from './table.js';
import { Refused } from './refused.js';

const PAGES = fileURLToPath(new URL('./public/', import.meta.url));

/**
 * Either `games`, as startGames() returns them, with a file for the table. Or a single `definition` with one `dataFile` for
 * both, which is all a game's own tests need. See Table for `previous` and `first`, and mark.js for `mark`.
 */
export async function createApp({ games, tableFile = ':memory:', previous, first, definition, dataFile, gameOptions = {}, mark = '', publicUrl, random, now, log, readyEvery = 2000 }) {
  const store = openStore(games ? tableFile : dataFile);
  games ??= [{ id: definition.id, name: definition.name, definition, store, game: definition.create({ ...gameOptions, db: store.db, random, now, log }) }];
  const table = new Table({ games, store, now, first, previous, log });
  const forTv = { joinUrl: publicUrl, qr: (await QRCode.toString(publicUrl, { type: 'svg', margin: 2 })).trim() };

  const web = express();
  web.disable('x-powered-by');
  web.get('/healthz', (_, reply) => reply.type('text').send('ok'));
  web.get('/', (_, reply) => reply.sendFile('phone.html', { root: PAGES }));
  web.get('/tv', (_, reply) => reply.sendFile('tv.html', { root: PAGES }));
  web.use('/base', express.static(PAGES, { index: false }));
  for (const { id, definition } of games) if (definition) web.use(`/game/${id}`, express.static(fileURLToPath(definition.publicDir), { index: false }));

  const http = createServer(web);
  const io = new Server(http, { maxHttpBufferSize: 16 * 1024 });

  // ---------- telling the screens ----------

  function show(socket) {
    const { role, token } = socket.data;
    if (role === 'tv') socket.emit('view', { ...table.view({ kind: 'tv' }), ...forTv, mark });
    if (role === 'phone') socket.emit('view', { ...table.view({ kind: 'phone', token }), mark });
  }
  function showAll() { for (const socket of io.of('/').sockets.values()) show(socket); }

  // The table doesn't hear when the game becomes ready to start, so look now and then.
  let reason = table.notReady;
  const readyTimer = setInterval(() => { if (reason !== (reason = table.notReady)) showAll(); }, readyEvery);

  // ---------- what a screen may ask ----------

  function seat(socket, token) {
    socket.data.token = token;
    const player = table.player(token);
    if (player) table.setConnected(player.id, true);
  }
  function needSeatless(socket) { if (table.player(socket.data.token)) throw new Refused('This phone has already joined'); }

  const requests = {
    hello(socket, { role, token }) {
      if (role !== 'tv' && role !== 'phone') throw new Refused('Unknown screen');
      socket.data.role = role;
      if (role === 'phone') { table.arrive(); seat(socket, typeof token === 'string' ? token : null); }
    },
    join(socket, { name }) {
      needSeatless(socket);
      const { token, playerId } = table.join(name);
      seat(socket, token);
      return { token, playerId };
    },
    claim(socket, { playerId }) {
      needSeatless(socket);
      const { token } = table.claim(playerId);
      seat(socket, token);
      return { token, playerId };
    },
    leave(socket) { table.leave(socket.data.token); },
    remove(socket, { step, playerId }) { table.remove(socket.data.token, step, playerId); },
    set(socket, { step, key, value }) { table.set(socket.data.token, step, key, value); },
    choose(socket, { step, game }) { table.choose(socket.data.token, step, game); },
    start(socket, { step }) { table.start(socket.data.token, step); },
    act(socket, { step, action }) { table.act(socket.data.token, step, action); },
    resume(socket, { step }) { table.resume(socket.data.token, step); },
    newGame(socket, { step }) { table.newGame(socket.data.token, step); }
  };

  io.on('connection', socket => {
    for (const [name, handle] of Object.entries(requests)) socket.on(name, (...args) => {
      const answer = typeof args.at(-1) === 'function' ? args.pop() : () => {};
      const data = args[0] && typeof args[0] === 'object' ? args[0] : {};
      try {
        const more = handle(socket, data);
        answer({ ok: true, ...more });
        showAll();
      } catch (e) {
        const refused = e?.refused === true; // our own, or a game's
        if (!refused) log(e?.stack ?? String(e));
        answer({ ok: false, reason: refused ? e.message : 'Something went wrong. Try again.' });
      }
    });
    socket.on('disconnect', () => {
      const player = table.player(socket.data.token);
      const elsewhere = [...io.of('/').sockets.values()].some(s => s !== socket && s.data.token === socket.data.token);
      if (player && !elsewhere) { table.setConnected(player.id, false); showAll(); }
    });
  });

  let closing;
  return {
    http, table,
    close: () => closing ??= (async () => {
      clearInterval(readyTimer);
      await io.close(); // also closes the web server
      for (const { game } of games) game?.close();
      for (const s of new Set([store, ...games.map(g => g.store)])) s?.close();
    })()
  };
}
