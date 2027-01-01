import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/public/host.js';

/** A host whose games load only when the test says so. `did` tells what happened, in order. */
function setup() {
  const did = [], waiting = {};
  const host = createHost({ left: () => did.push('left'), open: id => {
    did.push('open ' + id);
    return new Promise(done => { waiting[id] = () => done({ show: () => did.push('show ' + id), hide: () => did.push('hide ' + id), render: v => { did.push(`draw ${id}${v.n}`); return 'screen ' + v.n; } }); });
  } });
  return { host, did, waiting, since: () => did.splice(0) };
}
const A = n => ({ gameId: 'a', n }), B = n => ({ gameId: 'b', n });

test('a game is opened once, hidden when it is left, and shown again', async () => {
  const { host, waiting, since } = setup(), first = host.draw(A(1));
  waiting.a(); await first; await host.draw(A(2));
  assert.deepEqual(since(), ['open a', 'show a', 'draw a1', 'draw a2']);
  assert.equal(await host.draw(null), null);
  await host.draw(null);
  assert.deepEqual(since(), ['hide a', 'left']);
  await host.draw(A(3));
  assert.deepEqual(since(), ['show a', 'draw a3']);
});

test('going straight from one game to another leaves the first', async () => {
  const { host, waiting, since } = setup(), first = host.draw(A(1));
  waiting.a(); await first; since();
  const second = host.draw(B(2));
  assert.deepEqual(since(), ['hide a', 'left', 'open b']); // at once, not when b has loaded
  waiting.b(); await second;
  assert.deepEqual(since(), ['show b', 'draw b2']);
});

test('when games change while loading, only the last is drawn', async () => {
  const { host, waiting, since } = setup(), draws = [host.draw(A(1)), host.draw(B(2)), host.draw(A(3))];
  waiting.b(); waiting.a();
  assert.deepEqual(await Promise.all(draws), [null, null, { name: 'screen 3' }]);
  assert.deepEqual(since(), ['open a', 'open b', 'show a', 'draw a3']);
});

test('nothing is drawn when the lobby came back while loading', async () => {
  const { host, waiting, since } = setup(), draw = host.draw(A(1));
  await host.draw(null); waiting.a();
  assert.equal(await draw, null);
  assert.deepEqual(since(), ['open a']);
});
