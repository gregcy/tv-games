// The one table everybody sits at: who is playing, which game is chosen, which stage we are in, and saving. It knows nothing
// about the network or about any particular game.
import { randomUUID } from 'node:crypto';
import { Refused } from './refused.js';
import { upToDate } from './store.js';

const LONGEST_NAME = 14, LONG_AWAY = 10 * 60_000;

const whyBroken = ({ name, problem }) => `${name} can’t run: ${problem}`;

function need(ok, message = "You can't do that now") { if (!ok) throw new Refused(message); }

export class Table {
  #games; #store; #now; #log;
  #reported = new Set();    // troubles already in the log
  #state;                   // everything that is saved
  #connected = new Set();   // player ids
  #awaySince;               // when the last phone left, or null while somebody is here

  /**
   * `games` are { id, name, definition, game } or, when one can't run, { id, name, problem }. At least one can run.
   * `first` is the game to choose, and `previous()` gives a table to take over, when nothing is saved yet.
   */
  constructor({ games, store, now, first, previous = () => null, log = () => {} }) {
    this.#games = games; this.#store = store; this.#now = now; this.#log = log;
    const saved = store.load() ?? previous(), usable = games.find(g => g.id === first && !g.problem)?.id ?? this.#anyGame();
    this.#state = saved ? upToDate(saved, games[0].id) : { step: 0, stage: 'lobby', asking: false, players: [], gameId: usable, game: null, savedAt: now() };
    if (this.#chosen.problem && this.#state.stage !== 'playing') this.#state = { ...this.#state, ...this.#lobby() };
    this.#awaySince = this.#state.savedAt;
  }

  // ---------- which game ----------

  /** The chosen game. It can only be one that can't run if it broke, or was taken away, while it was being played. */
  get #chosen() {
    const { gameId } = this.#state;
    return this.#games.find(g => g.id === gameId) ?? { id: gameId, name: gameId, problem: 'it is not installed' };
  }
  get #definition() { return this.#chosen.definition ?? { settings: [], credit: '', minPlayers: 0, maxPlayers: 0 }; }
  get #broken() { return Boolean(this.#chosen.problem); }
  #anyGame() { return this.#games.find(g => !g.problem).id; }

  /** Back to the lobby, with the same game if it can run. */
  #lobby() { return { stage: 'lobby', asking: false, game: null, gameId: this.#broken ? this.#anyGame() : this.#state.gameId }; }

  /** Why the chosen game can't start yet, or null. */
  get notReady() {
    if (this.#broken) return null;
    try { return this.#chosen.game.ready(); } catch (e) { return this.#trouble('ready', e); }
  }

  /** A game failed where nobody asked it for anything, so there is no phone to tell. Logs it once and returns the text for the screens. */
  #trouble(where, e) {
    const { id, name } = this.#chosen, key = `${id} ${where} ${e?.message}`;
    if (!this.#reported.has(key)) { this.#reported.add(key); this.#log(e?.stack ?? String(e)); }
    return whyBroken({ name, problem: String(e?.message || e) });
  }

  choose(token, step, gameId) {
    this.#turn(token, step);
    need(this.#state.stage === 'lobby');
    const entry = this.#games.find(g => g.id === gameId);
    need(entry, 'That game is not here');
    need(!entry.problem, whyBroken(entry));
    this.#needRoom(entry);
    this.#change({ gameId });
  }

  #needRoom({ name, definition }) { need(this.#state.players.length <= definition.maxPlayers, `${name} takes at most ${definition.maxPlayers} players`); }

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
      need(stage === 'playing' && !asking && !this.#broken);
      const { game: rules } = this.#chosen;
      need(rules.remove, "This game can't go on without a player");
      need(players.length > minPlayers, `This game needs ${minPlayers} players. Start a new one instead.`);
      left.game = rules.remove(game, playerId);
      left.stage = rules.isOver(left.game) ? 'over' : 'playing';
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
    const { settings, gameId } = this.#state;
    this.#change({ settings: { ...settings, [gameId]: { ...settings?.[gameId], [key]: value } } });
  }

  start(token, step) {
    this.#turn(token, step);
    const { stage, players } = this.#state, { minPlayers } = this.#definition;
    need(stage === 'lobby');
    need(players.length >= minPlayers, `You need ${minPlayers} players to start`);
    this.#needRoom(this.#chosen);
    const reason = this.notReady;
    need(!reason, reason);
    this.#play(this.#chosen.game.start({ players: players.map(({ id, name, colour }) => ({ id, name, colour })), settings: this.#settings() }));
  }

  act(token, step, action) {
    const player = this.#turn(token, step), { stage, asking, game } = this.#state;
    need(stage !== 'lobby' && !asking && !this.#broken);
    this.#play(this.#chosen.game.act(game, player.id, action));
  }

  resume(token, step) {
    this.#turn(token, step);
    need(this.#state.asking && !this.#broken);
    this.#change({ asking: false });
  }

  /** Drops the game, if there is one, and goes back to the lobby with the same players. */
  newGame(token, step) {
    this.#turn(token, step);
    need(this.#state.stage !== 'lobby');
    this.#change(this.#lobby());
  }

  // ---------- what a screen may see ----------

  view(viewer) {
    const { step, stage, asking, players, game } = this.#state, d = this.#definition, chosen = this.#chosen;
    const you = viewer.kind === 'phone' ? this.player(viewer.token) : null;
    const shown = p => ({ id: p.id, name: p.name, colour: p.colour, connected: this.#connected.has(p.id) });
    let problem = this.#broken ? whyBroken(chosen) : null, seen = null;
    if (game && !problem) {
      try { seen = chosen.game.view(game, viewer.kind === 'phone' ? { kind: 'phone', playerId: you?.id ?? null } : { kind: 'tv' }); }
      catch (e) { problem = this.#trouble('view', e); }
    }
    return {
      step, stage: problem ? 'broken' : asking ? 'resume' : stage,
      gameId: chosen.id, games: this.#games.map(({ id, name, problem = null }) => ({ id, name, problem })), problem,
      gameName: chosen.name, credit: d.credit, minPlayers: d.minPlayers, maxPlayers: d.maxPlayers, settings: d.settings, chosen: this.#settings(),
      notReady: this.notReady,
      players: players.map(shown),
      canRemove: stage === 'playing' && !asking && !problem && players.length > d.minPlayers && Boolean(chosen.game.remove),
      you: you && shown(you),
      game: seen
    };
  }

  /** The chosen game's settings in force: what was picked, where that still exists, else the default. */
  #settings() {
    const { settings, gameId } = this.#state;
    return Object.fromEntries(this.#definition.settings.map(({ key, options, default: usual }) =>
      [key, options.find(([value]) => value === settings?.[gameId]?.[key])?.[0] ?? usual]));
  }

  #seated(token) { const player = this.player(token); need(player, 'Join the game first'); return player; }

  /** Every action names the step it was meant for, so a late or repeated tap does nothing. */
  #turn(token, step) {
    const player = this.#seated(token);
    need(step === this.#state.step, 'stale');
    return player;
  }

  #play(game) { this.#change({ game, stage: this.#chosen.game.isOver(game) ? 'over' : 'playing' }); }

  #change(changes) {
    const next = { ...this.#state, ...changes, step: this.#state.step + 1, savedAt: this.#now() };
    this.#store.save(next); // first on disk, then on the screens
    this.#state = next;
  }
}
