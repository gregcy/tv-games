// The smallest possible game, as an example: press the button, first to three points wins.
class Refused extends Error { refused = true; } // shown to the player, instead of being logged as a fault

export default {
  engine: 1,
  id: 'buzzer', name: 'Buzzer', credit: '', minPlayers: 2, maxPlayers: 4, settings: [],
  publicDir: new URL('./public/', import.meta.url),
  create: ({ notReady = null } = {}) => ({
    ready: () => notReady,
    start: ({ players }) => ({ scores: Object.fromEntries(players.map(p => [p.id, 0])) }),
    act(state, playerId, action) {
      if (action?.type === 'crash') throw new Error('a bug');
      if (action?.type === 'unbuzz') return { scores: { ...state.scores, [playerId]: state.scores[playerId] - 1 } };
      if (action?.type !== 'buzz' || this.isOver(state)) throw new Refused('Not now');
      return { scores: { ...state.scores, [playerId]: state.scores[playerId] + 1 } };
    },
    remove(state, playerId) { const { [playerId]: gone, ...scores } = state.scores; return { scores }; },
    view: state => state,
    isOver: state => Object.values(state.scores).some(n => n >= 3),
    close() {}
  })
};
