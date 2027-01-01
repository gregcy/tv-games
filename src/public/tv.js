// The TV page: the start screen, fitting the picture, staying connected. The game's own screen comes from /game/tv.js.
import { io } from '/socket.io/socket.io.esm.min.js';
import { h } from './dom.js';
import { openGame } from './load.js';
import { createHost } from './host.js';
import { watchMark } from './refresh.js';
import { sound } from './sound.js';
import { restAfter } from './rest.js';

const $ = id => document.getElementById(id);
const socket = io({ reconnectionDelay: 300, reconnectionDelayMax: 2000, timeout: 5000 });
let view = null;
const outdated = watchMark();
const host = createHost({ open: id => openGame({ page: 'tv', id, socket, leaving: screen => screen.render(null) }), left() {} });

// Measured with clientWidth, because innerWidth can be wrong on Android TV while the page is still settling.
function fit() {
  const { clientWidth: w, clientHeight: height } = document.documentElement, s = Math.min(w / 1920, height / 1080);
  $('stage').style.transform = `translate(${(w - 1920 * s) / 2}px, ${(height - 1080 * s) / 2}px) scale(${s})`;
}
addEventListener('resize', fit); fit();

// Moves the whole picture by a few pixels now and then, to be kind to an OLED screen.
const DRIFT = [[0, 0], [10, -8], [10, 8], [-10, 8], [-10, -8]];
let drift = 0;
setInterval(() => { const [x, y] = DRIFT[++drift % DRIFT.length]; $('drift').style.transform = `translate(${x}px, ${y}px)`; }, 30_000);

// And dims it when nobody has made a move for five minutes.
const news = restAfter(5 * 60_000, resting => document.body.classList.toggle('resting', resting));
news(); addEventListener('keydown', news);

socket.on('connect', () => socket.timeout(2000).emitWithAck('hello', { role: 'tv' }).then(() => { $('offline').hidden = true; }, () => { if (socket.connected) socket.disconnect().connect(); }));
socket.on('disconnect', () => { $('offline').hidden = false; });
socket.on('connect_error', () => { $('offline').hidden = false; });
socket.on('view', v => {
  if (outdated(v.mark)) return;
  if (v.step !== view?.step) { news(); window.TvApp?.moved(); } // moved: our Android app (tv-app/) keeps the screensaver away for a while
  view = v; render();
});

sound.onChange(on => { $('sound').hidden = on; });
for (const press of ['keydown', 'pointerdown', 'click']) addEventListener(press, () => sound.unlock());

function render() {
  const playing = view.stage === 'playing' || view.stage === 'over';
  document.title = view.gameName;
  $('lobby').hidden = view.stage !== 'lobby'; $('welcome').hidden = view.stage !== 'resume'; $('broken').hidden = view.stage !== 'broken';
  $('broken').querySelector('h1').textContent = view.problem ?? '';
  if (view.stage === 'lobby') {
    if (!$('qr').firstChild) $('qr').innerHTML = view.qr; // made by our own server
    $('lobby').querySelector('h1').textContent = view.gameName;
    $('lobby').querySelector('.address').textContent = view.joinUrl.replace(/^https?:\/\//, '');
    $('lobby').querySelector('ul').replaceChildren(...view.players.map(p => h('li', {}, p.name)));
    $('credit').textContent = view.credit;
  }
  host.draw(playing ? view : null);
}
