// What the server shows when there is no game to play. The page looks again every few seconds.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';

const escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

export function createIdleApp(message) {
  const web = express(), page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>TV games</title><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="5">
<link rel="stylesheet" href="/base/base.css">
<style>body { display: grid; place-content: center; padding: 24px; text-align: center; } h1 { font-size: clamp(34px, 5vw, 90px); } p { margin-top: 18px; font-size: clamp(20px, 2.4vw, 44px); color: var(--stone); }</style>
</head><body><main><h1>TV games</h1><p>${escape(message)}.</p></main></body></html>`;
  web.disable('x-powered-by');
  web.get('/healthz', (_, reply) => reply.type('text').send('ok'));
  web.get(['/', '/tv'], (_, reply) => reply.type('html').set('Cache-Control', 'no-store').send(page));
  web.use('/base', express.static(fileURLToPath(new URL('./public/', import.meta.url)), { index: false }));
  const http = createServer(web);
  return { http, close: () => new Promise(done => { http.close(done); http.closeAllConnections(); }) };
}
