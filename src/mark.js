// A fingerprint of the files the pages are made from, so that an open page can tell that it is out of date.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SKIP = new Set(['node_modules', '.git']);

function filesIn(folder) {
  return readdirSync(folder, { withFileTypes: true }).filter(f => !SKIP.has(f.name))
    .flatMap(f => f.isDirectory() ? filesIn(join(folder, f.name)) : f.isFile() ? [join(folder, f.name)] : []);
}
const sha = data => createHash('sha256').update(data).digest('hex');

/** The same for the same names and contents, whatever the order of the folders or the dates of the files. */
export const markOf = folders => sha(folders.map(folder => sha(filesIn(folder).map(f => `${relative(folder, f)} ${sha(readFileSync(f))}`).sort().join('\n'))).sort().join('\n'));
