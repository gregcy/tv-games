import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { markOf } from '../src/mark.js';

test('the mark changes with a file’s content or name, and not with its date', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-')), one = join(dir, 'one'), two = join(dir, 'two');
  try {
    mkdirSync(join(one, 'public'), { recursive: true }); mkdirSync(two);
    writeFileSync(join(one, 'game.js'), 'a'); writeFileSync(join(one, 'public', 'tv.js'), 'b'); writeFileSync(join(two, 'game.js'), 'c');
    const mark = () => markOf([one, two]), first = mark();
    assert.match(first, /^[0-9a-f]{64}$/);
    utimesSync(join(one, 'game.js'), 1, 1);
    mkdirSync(join(one, 'node_modules')); writeFileSync(join(one, 'node_modules', 'x.js'), 'x');
    assert.equal(mark(), first);
    assert.equal(markOf([two, one]), first);
    writeFileSync(join(one, 'public', 'tv.js'), 'B');
    const second = mark();
    renameSync(join(one, 'public', 'tv.js'), join(one, 'public', 'phone.js'));
    assert.equal(new Set([first, second, mark(), markOf([one])]).size, 4);
  } finally { rmSync(dir, { recursive: true }); }
});
