// One SQLite file. The base keeps the whole table in it as one JSON value; a game may add tables of its own through `db`.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try { db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS saved (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)`); }
  catch (e) { db.close(); throw e; }
  return {
    db,
    load() { const row = db.prepare('SELECT value FROM saved WHERE id = 1').get(); return row ? JSON.parse(row.value) : null; },
    save(value) { db.prepare('INSERT OR REPLACE INTO saved VALUES (1, ?)').run(JSON.stringify(value)); },
    close() { db.close(); }
  };
}

/** A table from before there were several games didn't say which one it was for, and had only that game's settings. */
export const upToDate = (saved, id) => saved.gameId ? saved : { ...saved, gameId: id, settings: { [id]: saved.settings ?? {} } };
