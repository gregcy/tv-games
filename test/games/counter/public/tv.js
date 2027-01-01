import { h } from '/base/dom.js';
export function mount(root) {
  return { render(view) { root.replaceChildren(...(view ? [h('h1', {}, `Count: ${view.game.count}`)] : [])); } };
}
