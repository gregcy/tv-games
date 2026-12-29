import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';

test('keeps the last thing saved, in a folder it makes itself', () => {
  const dir = mkdtempSync(join(tmpdir(), 'store-')), file = join(dir, 'new', 'play.sqlite');
  try {
    let store = openStore(file);
    assert.equal(store.load(), null);
    store.save({ step: 1 }); store.save({ step: 2, name: 'Ζωή' });
    store.close();
    store = openStore(file);
    assert.deepEqual(store.load(), { step: 2, name: 'Ζωή' });
    store.db.exec('CREATE TABLE of_a_game (x)');
    store.close();
  } finally { rmSync(dir, { recursive: true }); }
});
