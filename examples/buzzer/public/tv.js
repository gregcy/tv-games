import { h } from '/base/dom.js';
export function mount(root) {
  return { render(view) { root.replaceChildren(...(view ? view.players.map(p => h('h1', {}, `${p.name}: ${view.game.scores[p.id]}`)) : [])); } };
}
