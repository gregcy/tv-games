import { h } from '/base/dom.js';
export function mount(root, { act, newGame }) {
  return { render(view) {
    const over = view.stage === 'over';
    root.replaceChildren(h('div', { class: 'body center' }, h('h1', {}, over ? 'The end' : 'Press!'), h('p', {}, 'Your points: ' + view.game.scores[view.you.id])),
      h('div', { class: 'foot' }, h('button', { class: 'big', onclick: () => over ? newGame() : act({ type: 'buzz' }) }, over ? 'Play again' : 'Buzz')));
  } };
}
