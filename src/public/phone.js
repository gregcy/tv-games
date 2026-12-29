// The phone page: joining, the lobby, staying connected. The game's own screens are loaded from /game/phone.js.
import { io } from '/socket.io/socket.io.esm.min.js';
import { h, useStyles } from './dom.js';
import { tapGuard } from './taps.js';
import { createShake } from './shake.js';

const $ = id => document.getElementById(id);
const socket = io({ reconnectionDelay: 300, reconnectionDelayMax: 2000, timeout: 5000 });
let view = null, busy = false, screenName = '', refresh = null, game = null;

const taps = tapGuard();
document.addEventListener('click', e => { if (taps.tooSoon()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

const shake = createShake({ target: window, Motion: window.DeviceMotionEvent, changed: () => { if (view) render(); },
  allowed: () => !taps.tooSoon() && !$('menu').open && socket.connected && document.visibilityState === 'visible' });

// ---------- remembering who this phone is ----------

let token = null; // also kept here, in case the browser doesn't allow storage
try { token = localStorage.getItem('player'); } catch { /* private browsing */ }
function remember(t) {
  token = t;
  try { if (t) localStorage.setItem('player', t); else localStorage.removeItem('player'); } catch { /* as above */ }
}

// ---------- talking to the server ----------

let noticeTimer;
function notice(text) {
  $('notice').textContent = text; $('notice').hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 4000);
}

/** Sends one request at a time. Returns the answer, or null if it didn't work. */
async function ask(name, data = {}) {
  if (busy || !socket.connected) return null;
  busy = true;
  try {
    const answer = await socket.timeout(5000).emitWithAck(name, data);
    if (answer.ok) return answer;
    if (answer.reason !== 'stale') notice(answer.reason); // stale: somebody else was first, and the new view is on its way
  } catch { notice('No answer from the game. Try again.'); }
  finally { busy = false; }
  return null;
}
const act = async action => { await ask('act', { step: view.step, action }); };

function hello() { return socket.timeout(2000).emitWithAck('hello', { role: 'phone', token }); }
function online(yes) { $('offline').hidden = yes; $('app').inert = !yes; }
socket.on('connect', () => hello().then(() => online(true), () => { if (socket.connected) socket.disconnect().connect(); }));
socket.on('disconnect', () => online(false));
socket.on('connect_error', () => online(false));
socket.on('view', v => { view = v; render(); });

// A phone that was locked may have lost its connection without noticing. Check at once instead of waiting.
async function wake() {
  if (document.visibilityState !== 'visible') return;
  stayAwake();
  if (socket.connected) { try { await hello(); return; } catch { /* the connection is dead */ } }
  socket.disconnect().connect();
}
document.addEventListener('visibilitychange', wake);
addEventListener('pageshow', e => { if (e.persisted) wake(); });

let lock = null;
async function stayAwake() { // only possible over https
  if (!view?.you || view.stage !== 'playing' || lock || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
}

// ---------- the screens ----------

const button = (text, onclick, className = 'big') => h('button', { type: 'button', class: className, onclick }, text);

const screens = {
  join() {
    const input = h('input', { id: 'name', maxlength: 14, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'go' });
    const enter = async e => { e.preventDefault(); const r = await ask('join', { name: input.value }); if (r) { remember(r.token); input.blur(); } };
    const back = h('div', { class: 'foot', style: { marginTop: '28px' } });
    const form = h('form', { class: 'body', onsubmit: enter }, h('h1', {}, 'Join the game'), h('label', { for: 'name' }, 'Your name'), input,
      h('div', { class: 'foot', style: { marginTop: '18px' } }, h('button', { class: 'big' }, 'Join')), back);
    const update = () => {
      const away = view.players.filter(p => !p.connected), open = view.stage === 'lobby' && view.players.length < view.maxPlayers;
      form.querySelector('h1').textContent = open ? 'Join the game' : view.stage === 'lobby' ? 'This game is full' : 'A game is already going';
      for (const e of [form.querySelector('label'), input, form.querySelector('.foot')]) e.hidden = !open;
      back.replaceChildren(...(away.length ? [h('p', {}, open ? 'Already playing? Tap your name.' : 'If you were playing, tap your name to carry on.')] : open ? [] : [h('p', {}, 'Everyone in it is connected. Try again when it ends.')]),
        ...away.map(p => button(`I’m ${p.name}`, async () => { const r = await ask('claim', { playerId: p.id }); if (r) remember(r.token); })));
    };
    return [form, update];
  },

  lobby() {
    const people = h('ul', { class: 'people' }), why = h('p', { class: 'center' }), start = button('Start game', () => ask('start', { step: view.step }));
    const options = []; // everybody sees the same choices, so they come from the server
    const settings = view.settings.map(({ key, label, options: all }) => h('fieldset', { class: 'setting' }, h('legend', {}, label), h('div', { class: 'choices' }, all.map(([value, text]) => {
      const b = h('button', { type: 'button', onclick: () => ask('set', { step: view.step, key, value }) }, text);
      options.push([b, key, value]);
      return b;
    }))));
    const update = () => {
      for (const [b, key, value] of options) b.setAttribute('aria-pressed', String(view.chosen[key] === value));
      people.replaceChildren(...view.players.map(p => h('li', {}, p.name, h('small', {}, p.id === view.you.id ? 'you' : p.connected ? '' : 'phone is away'),
        p.id !== view.you.id && !p.connected && button('Remove', () => ask('remove', { step: view.step, playerId: p.id }), 'quiet'))));
      const missing = view.minPlayers - view.players.length;
      why.textContent = missing > 0 ? `Waiting for ${missing === 1 ? 'one more player' : missing + ' more players'}` : view.notReady ?? '';
      why.hidden = !why.textContent;
      start.disabled = missing > 0 || Boolean(view.notReady);
    };
    return [h('div', { class: 'body top' }, h('h1', {}, 'You’re in'), people, settings),
      h('div', { class: 'foot' }, why, start, button('Leave', async () => { if (await ask('leave')) remember(null); }, 'quiet')), update];
  },

  resume() {
    return [h('div', { class: 'body' }, h('h1', {}, 'Welcome back'), h('p', {}, 'You have an unfinished game.')),
      h('div', { class: 'foot' }, button('Carry on', () => ask('resume', { step: view.step })), button('Start a new game', confirmNew, 'quiet')), () => {}];
  }
};

// ---------- the menu, over everything else ----------

function closeMenu() { $('menu').close(); render(); }
function showMenu(name, title, text, ...buttons) {
  $('menu').replaceChildren(h('div', {}, h('h2', {}, title), text && h('p', {}, text), h('div', { class: 'foot' }, buttons, button('Keep playing', closeMenu, 'quiet'))));
  if (!$('menu').open) $('menu').showModal();
  taps.showing('menu ' + name);
}
function openMenu() {
  if (!view.canRemove) return confirmNew();
  showMenu('choice', 'Menu', null, button('Remove a player', chooseWho), button('Start a new game', confirmNew));
}
function confirmNew() {
  showMenu('new', 'Start a new game?', 'This ends the game you’re playing. Start a new one?', button('Start a new game', async () => { closeMenu(); await ask('newGame', { step: view.step }); }));
}
function chooseWho() {
  showMenu('who', 'Who is leaving?', null, ...view.players.map(p => button(p.id === view.you.id ? `${p.name} (you)` : p.name, () => confirmRemove(p))));
}
function confirmRemove(p) {
  showMenu('remove', `Remove ${p.name}?`, 'The game goes on without them. They can’t come back into it.', button(`Remove ${p.name}`, async () => { closeMenu(); await ask('remove', { step: view.step, playerId: p.id }); }));
}
$('bar').querySelector('.menu').addEventListener('click', openMenu);

async function render() {
  document.title = view.gameName;
  const playing = view.you && (view.stage === 'playing' || view.stage === 'over');
  $('bar').hidden = !playing; $('game').hidden = !playing; $('screen').hidden = playing;
  if ((view.stage === 'lobby' || !view.you) && $('menu').open) $('menu').close();

  if (playing) {
    screenName = ''; $('screen').replaceChildren();
    $('bar').querySelector('.me').textContent = view.you.name;
    if (view.stage === 'playing') stayAwake();
    game ??= Promise.all([import('/game/phone.js'), useStyles('/game/phone.css')]).then(([m]) => m.mount($('game'), { act, shake, newGame: () => ask('newGame', { step: view.step }) }));
    const g = await game; // the view may have moved on meanwhile
    if (view.you && view.game) { const name = g.render(view); if (!$('menu').open) taps.showing(`${view.stage} ${name}`); }
    return;
  }
  document.body.style.background = '';
  shake.when(null);
  if (!view.you && token && socket.connected) remember(null); // from a game that is no longer there
  const name = !view.you ? 'join' : view.stage;
  if (name !== screenName) {
    const parts = screens[name](); refresh = parts.pop(); screenName = name;
    $('screen').replaceChildren(...parts); scrollTo(0, 0);
  }
  refresh();
  if (!$('menu').open) taps.showing(name);
}
