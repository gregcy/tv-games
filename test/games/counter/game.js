// A second tiny game, for testing several games together: count to the goal. Its screens are green, to notice styles that stay behind.
class Refused extends Error { refused = true; }

export default {
  engine: 1,
  id: 'counter', name: 'Counter', credit: '', minPlayers: 2, maxPlayers: 3,
  settings: [{ key: 'goal', label: 'Goal', options: [['2', 'Two'], ['5', 'Five']], default: '2' }],
  publicDir: new URL('./public/', import.meta.url),
  create: () => ({
    ready: () => null,
    start: ({ settings }) => ({ count: 0, goal: Number(settings.goal) }),
    act(state, playerId, action) {
      if (action?.type !== 'count' || this.isOver(state)) throw new Refused('Not now');
      return { ...state, count: state.count + 1 };
    },
    remove: state => state,
    view: state => state,
    isOver: state => state.count >= state.goal,
    close() {}
  })
};
