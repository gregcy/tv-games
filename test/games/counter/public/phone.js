import { h } from '/base/dom.js';
export function mount(root, { act, newGame }) {
  return { render(view) {
    const over = view.stage === 'over';
    root.replaceChildren(h('div', { class: 'body center' }, h('h1', {}, `Count: ${view.game.count}`)),
      h('div', { class: 'foot' }, h('button', { class: 'big', onclick: () => over ? newGame() : act({ type: 'count' }) }, over ? 'Play again' : 'Count')));
    return over ? 'over' : 'count';
  } };
}
