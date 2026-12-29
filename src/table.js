// The one table everybody sits at: who is playing, which stage we are in, and saving. It knows nothing about the network
// or about any particular game.
import { randomUUID } from 'node:crypto';
import { Refused } from './refused.js';

const LONGEST_NAME = 14, LONG_AWAY = 10 * 60_000;

function need(ok, message = "You can't do that now") { if (!ok) throw new Refused(message); }

export class Table {
  #definition; #game; #store; #now;
  #state;                   // everything that is saved
  #connected = new Set();   // player ids
  #awaySince;               // when the last phone left, or null while somebody is here

  constructor({ definition, game, store, now }) {
    this.#definition = definition; this.#game = game; this.#store = store; this.#now = now;
    this.#state = store.load() ?? { step: 0, stage: 'lobby', asking: false, players: [], game: null, savedAt: now() };
    this.#awaySince = this.#state.savedAt;
  }

  // ---------- players ----------

  player(token) { return this.#state.players.find(p => p.token === token) ?? null; }

  join(name) {
    const { players, stage } = this.#state;
    name = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    need(name, 'Please enter a name');
    need(name.length <= LONGEST_NAME, `Please use a name of at most ${LONGEST_NAME} letters`);
    need(players.length < this.#definition.maxPlayers, 'This game is full');
    need(stage === 'lobby', 'A game is already going');
    const same = players.find(p => p.name.toLowerCase() === name.toLowerCase());
    need(!same, `There's already a ${same?.name}. Choose another name.`);
    let colour = 0;
    while (players.some(p => p.colour === colour)) colour++;
    const player = { id: randomUUID(), name, colour, token: randomUUID() };
    this.#change({ players: [...players, player] });
    return { token: player.token, playerId: player.id };
  }

  /** Takes over a name whose phone has gone, for a lost phone or a cleared browser. */
  claim(playerId) {
    const player = this.#state.players.find(p => p.id === playerId);
    need(player, 'That player is not in this game');
    need(!this.#connected.has(playerId), `${player.name}'s phone is still connected`);
    const token = randomUUID();
    this.#change({ players: this.#state.players.map(p => p === player ? { ...p, token } : p) });
    return { token, playerId };
  }

  leave(token) {
    const player = this.#seated(token);
    need(this.#state.stage === 'lobby');
    this.#connected.delete(player.id);
    this.#change({ players: this.#state.players.filter(p => p !== player) });
  }

  /** Takes somebody out: in the lobby a name whose phone has gone, in a game anybody, as long as enough stay. */
  remove(token, step, playerId) {
    this.#turn(token, step);
    const { players, stage, asking, game } = this.#state, player = players.find(p => p.id === playerId), { minPlayers } = this.#definition;
    need(player, 'That player is not in this game');
    const left = { players: players.filter(p => p !== player) };
    if (stage === 'lobby') need(!this.#connected.has(playerId), `${player.name}'s phone is still connected`);
    else {
      need(stage === 'playing' && !asking);
      need(this.#game.remove, "This game can't go on without a player");
      need(players.length > minPlayers, `This game needs ${minPlayers} players. Start a new one instead.`);
      left.game = this.#game.remove(game, playerId);
      left.stage = this.#game.isOver(left.game) ? 'over' : 'playing';
    }
    this.#change(left);
    this.#connected.delete(playerId);
  }

  setConnected(playerId, connected) {
    if (connected) { this.arrive(); this.#connected.add(playerId); this.#awaySince = null; }
    else if (this.#connected.delete(playerId) && !this.#connected.size) this.#awaySince = this.#now();
  }

  /** A phone has turned up. If everyone had been away for long, ask whether to carry on with the game. */
  arrive() {
    if (this.#state.stage === 'playing' && !this.#state.asking && this.#awaySince !== null && this.#now() - this.#awaySince > LONG_AWAY) this.#change({ asking: true });
  }

  // ---------- the game ----------

  /** Changes one setting for the next game, for everybody. */
  set(token, step, key, value) {
    this.#turn(token, step);
    need(this.#state.stage === 'lobby');
    need(this.#definition.settings.some(s => s.key === key && s.options.some(([v]) => v === value)));
    this.#change({ settings: { ...this.#state.settings, [key]: value } });
  }

  start(token, step) {
    this.#turn(token, step);
    const { stage, players } = this.#state, { minPlayers } = this.#definition;
    need(stage === 'lobby');
    need(players.length >= minPlayers, `You need ${minPlayers} players to start`);
    const reason = this.#game.ready();
    need(!reason, reason);
    this.#play(this.#game.start({ players: players.map(({ id, name, colour }) => ({ id, name, colour })), settings: this.#chosen() }));
  }

  act(token, step, action) {
    const player = this.#turn(token, step), { stage, asking, game } = this.#state;
    need(stage !== 'lobby' && !asking);
    this.#play(this.#game.act(game, player.id, action));
  }

  resume(token, step) {
    this.#turn(token, step);
    need(this.#state.asking);
    this.#change({ asking: false });
  }

  /** Drops the game, if there is one, and goes back to the lobby with the same players. */
  newGame(token, step) {
    this.#turn(token, step);
    need(this.#state.stage !== 'lobby');
    this.#change({ stage: 'lobby', asking: false, game: null });
  }

  // ---------- what a screen may see ----------

  view(viewer) {
    const { step, stage, asking, players, game } = this.#state, d = this.#definition;
    const you = viewer.kind === 'phone' ? this.player(viewer.token) : null;
    const shown = p => ({ id: p.id, name: p.name, colour: p.colour, connected: this.#connected.has(p.id) });
    return {
      step, stage: asking ? 'resume' : stage,
      gameName: d.name, credit: d.credit, minPlayers: d.minPlayers, maxPlayers: d.maxPlayers, settings: d.settings, chosen: this.#chosen(),
      notReady: this.#game.ready(),
      players: players.map(shown),
      canRemove: stage === 'playing' && !asking && players.length > d.minPlayers && Boolean(this.#game.remove),
      you: you && shown(you),
      game: game && this.#game.view(game, viewer.kind === 'phone' ? { kind: 'phone', playerId: you?.id ?? null } : { kind: 'tv' })
    };
  }

  /** The settings in force: what was chosen, where that still exists, else the default. */
  #chosen() {
    return Object.fromEntries(this.#definition.settings.map(({ key, options, default: usual }) =>
      [key, options.find(([value]) => value === this.#state.settings?.[key])?.[0] ?? usual]));
  }

  #seated(token) { const player = this.player(token); need(player, 'Join the game first'); return player; }

  /** Every action names the step it was meant for, so a late or repeated tap does nothing. */
  #turn(token, step) {
    const player = this.#seated(token);
    need(step === this.#state.step, 'stale');
    return player;
  }

  #play(game) { this.#change({ game, stage: this.#game.isOver(game) ? 'over' : 'playing' }); }

  #change(changes) {
    const next = { ...this.#state, ...changes, step: this.#state.step + 1, savedAt: this.#now() };
    this.#store.save(next); // first on disk, then on the screens
    this.#state = next;
  }
}
