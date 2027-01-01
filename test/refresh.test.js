import test from 'node:test';
import assert from 'node:assert/strict';
import { watchMark } from '../src/public/refresh.js';

test('the page reloads once when the mark changes', () => {
  let reloads = 0;
  const outdated = watchMark(() => reloads++);
  assert.deepEqual(['a', 'a', 'b', 'b'].map(outdated), [false, false, true, true]);
  assert.equal(reloads, 1);
});
