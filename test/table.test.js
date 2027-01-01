import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { Table } from '../src/table.js';
import buzzer from '../examples/buzzer/game.js';
import counter from './games/counter/game.js';

const TV = { kind: 'tv' }, phone = token => ({ kind: 'phone', token });
const refused = (fn, message) => assert.throws(fn, e => e.refused === true && (!message || e.message === message));
const MINUTE = 60_000;

const running = (definition, options) => ({ id: definition.id, name: definition.name, definition, game: definition.create(options) });
const BAD = { id: 'bad', name: 'Bad', problem: 'a typo' };
function setup({ store = openStore(':memory:'), clock = { now: 1_000_000 }, definition = buzzer, notReady, games = [running(definition, { notReady })], first, previous, log } = {}) {
  const make = (now = games) => new Table({ games: now, first, previous, log, store, now: () => clock.now });
  return { store, clock, make, table: make() };
}
/** A running game with Ben and Ann, both connected. */
function playing(options) {
  const s = setup(options), ben = s.table.join('Ben'), ann = s.table.join('Ann');
  for (const p of [ben, ann]) s.table.setConnected(p.playerId, true);
  s.table.start(ben.token, s.table.view(TV).step);
  return { ...s, ben, ann, step: () => s.table.view(TV).step };
}

test('joining gives a token, a tidy name and the first free colour', () => {
  const { table } = setup();
  const ben = table.join('  Ben  '), ann = table.join('Ann');
  assert.notEqual(ben.token, ann.token);
  assert.deepEqual(table.view(TV).players.map(p => [p.name, p.colour]), [['Ben', 0], ['Ann', 1]]);
  assert.equal(table.view(phone(ben.token)).you.name, 'Ben');
  assert.equal(table.view(phone('nonsense')).you, null);
  table.leave(ben.token);
  table.join('Cy');
  assert.deepEqual(table.view(TV).players.map(p => [p.name, p.colour]), [['Ann', 1], ['Cy', 0]]);
});

test('names must be usable and different', () => {
  const { table } = setup();
  table.join('Ben');
  for (const name of ['', '   ', 'x'.repeat(15), null, 7, {}]) refused(() => table.join(name));
  refused(() => table.join('ben '), "There's already a Ben. Choose another name.");
  table.join('x'.repeat(14));
});

test('a full game takes nobody else', () => {
  const { table } = setup();
  for (const name of ['A', 'B', 'C', 'D']) table.join(name);
  refused(() => table.join('E'), 'This game is full');
});

test('nobody joins or leaves once the game is going', () => {
  const { table, ben } = playing();
  refused(() => table.join('Cy'));
  refused(() => table.leave(ben.token));
});

test('starting needs enough players and a game that is ready', () => {
  const { table } = setup(), ben = table.join('Ben'), step = () => table.view(TV).step;
  refused(() => table.start(ben.token, step()));
  table.join('Ann');
  refused(() => table.start('nonsense', step()));
  table.start(ben.token, step());
  assert.equal(table.view(TV).stage, 'playing');

  const waiting = setup({ notReady: 'Still loading' }).table, a = waiting.join('A'); waiting.join('B');
  assert.equal(waiting.view(TV).notReady, 'Still loading');
  refused(() => waiting.start(a.token, waiting.view(TV).step), 'Still loading');
});

test('everybody shares one set of settings, which the game gets and the next game keeps', () => {
  let got;
  const definition = { ...buzzer, settings: [{ key: 'size', label: 'Size', options: [['s', 'Small'], ['l', 'Large']], default: 's' }],
    create: () => ({ ...buzzer.create(), start: o => { got = o; return { scores: {} }; } }) };
  const { table } = setup({ definition }), a = table.join('A'), b = table.join('B'), step = () => table.view(TV).step;
  assert.deepEqual(table.view(TV).chosen, { size: 's' });
  table.set(b.token, step(), 'size', 'l');
  assert.deepEqual(table.view({ kind: 'phone', token: a.token }).chosen, { size: 'l' });
  for (const [key, value] of [['size', 'xxl'], ['other', 's'], ['__proto__', 's'], [undefined, undefined]]) refused(() => table.set(a.token, step(), key, value));
  refused(() => table.set(a.token, step() - 1, 'size', 's'), 'stale');
  refused(() => table.set('nonsense', step(), 'size', 's'));
  table.start(a.token, step());
  assert.deepEqual(got.settings, { size: 'l' });
  assert.deepEqual(Object.keys(got.players[0]).sort(), ['colour', 'id', 'name']); // no tokens for the game
  refused(() => table.set(a.token, step(), 'size', 's'));
  table.newGame(a.token, step());
  assert.deepEqual(table.view(TV).chosen, { size: 'l' });
});

test('an action from an old step changes nothing', () => {
  const { table, ben, ann, step } = playing(), old = step();
  table.act(ben.token, old, { type: 'buzz' });
  assert.equal(step(), old + 1);
  const before = table.view(TV);
  for (const fn of [() => table.act(ann.token, old, { type: 'buzz' }), () => table.newGame(ann.token, old), () => table.resume(ann.token, old), () => table.start(ann.token, old), () => table.act(ann.token, undefined, { type: 'buzz' })])
    refused(fn, 'stale');
  assert.deepEqual(table.view(TV), before);
});

test('a refused action changes nothing', () => {
  const { table, ben, step } = playing(), before = table.view(TV);
  refused(() => table.act(ben.token, step(), { type: 'dance' }), 'Not now');
  refused(() => table.act('nonsense', step(), { type: 'buzz' }));
  assert.deepEqual(table.view(TV), before);
});

test('the game ends, can be taken back, and can start again with the same players', () => {
  const { table, ben, step } = playing();
  for (let i = 0; i < 3; i++) table.act(ben.token, step(), { type: 'buzz' });
  assert.equal(table.view(TV).stage, 'over');
  table.act(ben.token, step(), { type: 'unbuzz' });
  assert.equal(table.view(TV).stage, 'playing');
  table.newGame(ben.token, step());
  const view = table.view(TV);
  assert.deepEqual([view.stage, view.game, view.players.map(p => p.name)], ['lobby', null, ['Ben', 'Ann']]);
});

test('a name can be taken over only while its phone is away', () => {
  const { table, ben } = playing();
  refused(() => table.claim(ben.playerId), "Ben's phone is still connected");
  refused(() => table.claim('nobody'));
  table.setConnected(ben.playerId, false);
  const again = table.claim(ben.playerId);
  assert.equal(again.playerId, ben.playerId);
  assert.equal(table.player(ben.token), null);
  assert.equal(table.player(again.token).name, 'Ben');
});

test('everything is still there after a restart', () => {
  const { table, make, ben, step } = playing();
  table.act(ben.token, step(), { type: 'buzz' });
  const before = table.view(phone(ben.token)), after = make().view(phone(ben.token));
  const gone = v => ({ ...v, you: { ...v.you, connected: false }, players: v.players.map(p => ({ ...p, connected: false })) });
  assert.deepEqual(after, gone(before));
});

test('after everyone has been away for over ten minutes, the phones ask whether to carry on', () => {
  for (const [minutes, stage] of [[9, 'playing'], [11, 'resume']]) {
    const { table, clock, ben, ann, step } = playing();
    table.setConnected(ben.playerId, false);
    clock.now += 30 * MINUTE; // Ann is still there, so this doesn't count
    table.setConnected(ann.playerId, false);
    clock.now += minutes * MINUTE;
    table.arrive();
    assert.equal(table.view(TV).stage, stage);
    if (stage === 'resume') {
      refused(() => table.act(ben.token, step(), { type: 'buzz' }));
      table.resume(ben.token, step());
      assert.equal(table.view(TV).stage, 'playing');
    }
  }
});

test('after a restart, time away counts from the last save', () => {
  const { make, clock, ben, table } = playing();
  clock.now += 5 * MINUTE;
  const soon = make(); soon.arrive();
  assert.equal(soon.view(TV).stage, 'playing');
  clock.now += 6 * MINUTE;
  const later = make(); later.arrive();
  assert.equal(later.view(TV).stage, 'resume');
  later.newGame(ben.token, later.view(TV).step);
  assert.deepEqual([later.view(TV).stage, later.view(TV).players.length], ['lobby', 2]);
  assert.ok(table);
});

test('no view contains a token', () => {
  const { table, ben, ann } = playing();
  for (const viewer of [TV, phone(ben.token), phone(ann.token), phone('nonsense')]) {
    const text = JSON.stringify(table.view(viewer));
    for (const { token } of [ben, ann]) assert.ok(!text.includes(token));
  }
});

function three() {
  const s = setup(), [ben, ann, cy] = ['Ben', 'Ann', 'Cy'].map(name => s.table.join(name)), step = () => s.table.view(TV).step;
  for (const p of [ben, ann, cy]) s.table.setConnected(p.playerId, true);
  s.table.start(ben.token, step());
  return { ...s, ben, ann, cy, step };
}

test('anybody can remove a player from a game, and it goes on without them', () => {
  const { table, ben, ann, cy, step, make } = three();
  table.act(ben.token, step(), { type: 'buzz' });
  assert.equal(table.view(TV).canRemove, true);
  table.remove(ben.token, step(), cy.playerId);
  for (const t of [table, make()]) {
    const view = t.view(TV);
    assert.deepEqual(view.players.map(p => p.name), ['Ben', 'Ann']);
    assert.deepEqual(view.game.scores, { [ben.playerId]: 1, [ann.playerId]: 0 });
  }
  assert.equal(table.view(phone(cy.token)).you, null);
  refused(() => table.act(cy.token, step(), { type: 'buzz' }));
  refused(() => table.join('Cy'), 'A game is already going');
});

test('a game keeps the players it needs', () => {
  const { table, ben, ann, step } = playing();
  assert.equal(table.view(TV).canRemove, false);
  refused(() => table.remove(ben.token, step(), ann.playerId), 'This game needs 2 players. Start a new one instead.');
});

test('removing is refused to strangers, late taps, and for nobody', () => {
  const { table, ben, cy, step } = three();
  refused(() => table.remove('nonsense', step(), cy.playerId));
  refused(() => table.remove(ben.token, step() - 1, cy.playerId), 'stale');
  for (const id of ['nobody', null, undefined, {}]) refused(() => table.remove(ben.token, step(), id), 'That player is not in this game');
});

test('a game that cannot go on without a player says so', () => {
  const definition = { ...buzzer, create: options => { const { remove, ...game } = buzzer.create(options); return game; } };
  const s = setup({ definition }), [ben, , cy] = ['Ben', 'Ann', 'Cy'].map(name => s.table.join(name));
  s.table.start(ben.token, s.table.view(TV).step);
  assert.equal(s.table.view(TV).canRemove, false);
  refused(() => s.table.remove(ben.token, s.table.view(TV).step, cy.playerId), "This game can't go on without a player");
});

test('in the lobby only somebody whose phone is away can be removed', () => {
  const { table } = setup(), ben = table.join('Ben'), ann = table.join('Ann'), step = () => table.view(TV).step;
  for (const p of [ben, ann]) table.setConnected(p.playerId, true);
  refused(() => table.remove(ben.token, step(), ann.playerId), "Ann's phone is still connected");
  table.setConnected(ann.playerId, false);
  table.remove(ben.token, step(), ann.playerId);
  assert.deepEqual(table.view(TV).players.map(p => p.name), ['Ben']);
});

// ---------- several games ----------

const both = () => [running(buzzer), running(counter)];

test('any phone chooses the game in the lobby, and everybody sees it', () => {
  const { table } = setup({ games: both() }), ben = table.join('Ben'), ann = table.join('Ann'), step = () => table.view(TV).step;
  assert.equal(table.view(TV).gameId, 'buzzer');
  assert.deepEqual(table.view(TV).games, [{ id: 'buzzer', name: 'Buzzer', problem: null }, { id: 'counter', name: 'Counter', problem: null }]);
  for (const id of ['nothing', undefined, '__proto__']) refused(() => table.choose(ann.token, step(), id));
  refused(() => table.choose('nonsense', step(), 'counter'));
  refused(() => table.choose(ann.token, step() - 1, 'counter'), 'stale');
  table.choose(ann.token, step(), 'counter');
  const v = table.view(phone(ben.token));
  assert.deepEqual([v.gameId, v.gameName, v.maxPlayers, v.settings[0].key, v.chosen, v.players.map(p => p.name)], ['counter', 'Counter', 3, 'goal', { goal: '2' }, ['Ben', 'Ann']]);
  table.start(ben.token, step());
  assert.deepEqual(table.view(TV).game, { count: 0, goal: 2 });
  refused(() => table.choose(ann.token, step(), 'buzzer'));
});

test('a game is not chosen for more people than it takes', () => {
  const { table } = setup({ games: both() }), [a] = ['A', 'B', 'C', 'D'].map(name => table.join(name));
  refused(() => table.choose(a.token, table.view(TV).step, 'counter'), 'Counter takes at most 3 players');
  assert.equal(table.view(TV).gameId, 'buzzer');
});

test('each game keeps its own settings', () => {
  const { table, make } = setup({ games: both() }), a = table.join('A'), step = () => table.view(TV).step;
  table.choose(a.token, step(), 'counter');
  table.set(a.token, step(), 'goal', '5');
  table.choose(a.token, step(), 'buzzer');
  assert.deepEqual(table.view(TV).chosen, {});
  table.choose(a.token, step(), 'counter');
  assert.deepEqual(table.view(TV).chosen, { goal: '5' });
  assert.deepEqual([make().view(TV).gameId, make().view(TV).chosen], ['counter', { goal: '5' }]);
});

test('a game that can’t run is listed and not chosen', () => {
  const { table } = setup({ games: [BAD, ...both()] }), a = table.join('A');
  assert.deepEqual(table.view(TV).games[0], { id: 'bad', name: 'Bad', problem: 'a typo' });
  refused(() => table.choose(a.token, table.view(TV).step, 'bad'), 'Bad can’t run: a typo');
});

test('the first choice is the one asked for, else the first that runs', () => {
  for (const [first, id] of [['counter', 'counter'], ['bad', 'buzzer'], ['nowhere', 'buzzer'], [undefined, 'buzzer'], ['', 'buzzer']])
    assert.equal(setup({ games: [BAD, ...both()], first }).table.view(TV).gameId, id);
});

test('an old table is taken over, with its settings', () => {
  const old = (() => { const { table, store, ben } = playing(); assert.ok(table); return { ben, saved: store.load() }; })();
  const { table } = setup({ games: both(), first: 'counter', previous: () => old.saved });
  assert.deepEqual([table.view(TV).stage, table.view(TV).gameId, table.view(phone(old.ben.token)).you.name], ['playing', 'buzzer', 'Ben']);

  const store = openStore(':memory:'); // one game, and a file from before
  store.save({ step: 4, stage: 'lobby', asking: false, players: [], game: null, settings: { goal: '5' }, savedAt: 1 });
  const alone = setup({ store, definition: counter, previous: () => assert.fail('there is a saved table') }).table.view(TV);
  assert.deepEqual([alone.step, alone.gameId, alone.chosen], [4, 'counter', { goal: '5' }]);
});

test('when the chosen game can’t run, another takes its place', () => {
  const broken = [running(counter), { id: 'buzzer', name: 'Buzzer', problem: 'a typo' }];
  for (const over of [false, true]) {
    const s = over ? playing({ games: both() }) : setup({ games: both() });
    if (over) for (let i = 0; i < 3; i++) s.table.act(s.ben.token, s.step(), { type: 'buzz' }); else s.table.join('Ben');
    assert.equal(s.table.view(TV).stage, over ? 'over' : 'lobby');
    const v = s.make(broken).view(TV);
    assert.deepEqual([v.stage, v.gameId, v.game, v.players[0].name], ['lobby', 'counter', null, 'Ben']);
  }
});

test('a game that breaks while it is being played is kept until somebody starts a new one', () => {
  for (const [problem, text] of [['a typo', 'Buzzer can’t run: a typo'], [null, 'buzzer can’t run: it is not installed']]) {
    const s = playing({ games: both() }), { ben, ann, clock } = s;
    s.table.act(ben.token, s.step(), { type: 'buzz' });
    const broken = [...(problem ? [{ id: 'buzzer', name: 'Buzzer', problem }] : []), running(counter)];
    const table = s.make(broken), step = () => table.view(TV).step, v = table.view(TV);
    assert.deepEqual([v.stage, v.problem, v.game, v.gameId, v.canRemove, v.notReady], ['broken', text, null, 'buzzer', false, null]);
    for (const attempt of [() => table.act(ben.token, step(), { type: 'buzz' }), () => table.resume(ben.token, step()), () => table.set(ben.token, step(), 'goal', '5'),
      () => table.start(ben.token, step()), () => table.choose(ben.token, step(), 'counter'), () => table.remove(ben.token, step(), ann.playerId)]) refused(attempt);
    const { token } = table.claim(ann.playerId);
    assert.equal(table.view(phone(token)).you.name, 'Ann');

    assert.deepEqual([s.make().view(TV).stage, s.make().view(TV).game.scores[ben.playerId], s.make().view(TV).problem], ['playing', 1, null]); // put right
    clock.now += 11 * MINUTE;
    const late = s.make(broken); late.arrive();
    assert.equal(late.view(TV).stage, 'broken');
    late.newGame(ben.token, late.view(TV).step);
    assert.deepEqual([late.view(TV).stage, late.view(TV).gameId, late.view(TV).players.length], ['lobby', 'counter', 2]);
  }
});

test('too many people for the game that took over: starting is refused, and nobody is thrown out', () => {
  const s = setup({ games: both() }), [a] = ['A', 'B', 'C', 'D'].map(name => s.table.join(name)), table = s.make([running(counter)]);
  refused(() => table.start(a.token, table.view(TV).step), 'Counter takes at most 3 players');
  assert.equal(table.view(TV).players.length, 4);
});

test('a game that fails while it runs is no dead end', () => {
  const log = []; let faulty = '';
  const fails = name => { if (faulty === name) throw new Error('disk I/O error'); };
  const definition = { ...buzzer, create: () => { const game = buzzer.create(); return { ...game, ready() { fails('ready'); return null; }, view(state) { fails('view'); return state; } }; } };
  const s = setup({ games: [running(definition), running(counter)], log: m => log.push(m) }), { table } = s, ben = table.join('Ben'), step = () => table.view(TV).step;
  table.join('Ann');
  faulty = 'ready';
  assert.deepEqual([table.view(TV).stage, table.view(TV).notReady, table.notReady], ['lobby', 'Buzzer can’t run: disk I/O error', 'Buzzer can’t run: disk I/O error']);
  refused(() => table.start(ben.token, step()), 'Buzzer can’t run: disk I/O error');
  faulty = '';
  table.start(ben.token, step());
  faulty = 'view';
  const v = table.view(phone(ben.token));
  assert.deepEqual([v.stage, v.problem, v.game, v.canRemove, v.you.name], ['broken', 'Buzzer can’t run: disk I/O error', null, false, 'Ben']);
  table.view(TV);
  assert.equal(log.length, 2); // each kind of trouble once, not for every screen
  table.newGame(ben.token, step());
  assert.equal(table.view(TV).stage, 'lobby');
  table.choose(ben.token, step(), 'counter');
});
