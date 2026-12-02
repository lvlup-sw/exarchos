/** One-time conversion of the catalog source keys that changed in Strategos Contracts 0.17.0. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { parseInvariantEntries } from '../../src/workflow/policy/invariants-loader.js';

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** Finds key edits under enforcement only. The replacement retains all surrounding source bytes. */
function collectEdits(node: unknown, location: string, edits: Edit[]): void {
  if (isAlias(node)) throw new Error(`${location}: inline YAML aliases before converting check rules`);
  if (isSeq(node)) {
    node.items.forEach((child, index) => collectEdits(child, `${location}[${index}]`, edits));
    return;
  }
  if (!isMap(node)) return;
  if (node.has('fileGlob') && node.has('file-glob')) {
    throw new Error(`${location}: has both fileGlob and file-glob; choose the intended glob`);
  }
  for (const { key, value } of node.items) {
    if (!isScalar(key)) throw new Error(`${location}: check rules require scalar keys`);
    if (key.value === 'fileGlob' && key.range != null) {
      edits.push({ start: key.range[0], end: key.range[1], text: 'file-glob' });
    }
    collectEdits(value, `${location}.${String(key.value)}`, edits);
  }
}

export function migrateStrategosCatalog(source: string): { readonly text: string; readonly changes: number } {
  const open = /^\uFEFF?---[ \t]*\r?\n/.exec(source);
  if (open === null) throw new Error('expected a Markdown catalog with YAML frontmatter');
  const start = open[0].length;
  const rest = source.slice(start);
  const close = /^---[ \t]*(?:\r?$)/m.exec(rest);
  if (close === null) throw new Error('expected the closing YAML frontmatter marker');

  const frontmatter = rest.slice(0, close.index);
  const doc = parseDocument(frontmatter);
  if (doc.errors.length > 0) throw new Error(doc.errors.map((err) => err.message).join('\n'));
  const entries = doc.get('invariants', true);
  if (!isSeq(entries)) throw new Error('expected an invariants array in the catalog frontmatter');

  const edits: Edit[] = [];
  entries.items.forEach((entry, index) => {
    if (!isMap(entry)) throw new Error(`invariants[${index}]: expected an entry map`);
    const id = entry.get('id');
    const enforcement = entry.get('enforcement', true);
    if (isAlias(enforcement)) throw new Error(`${String(id)}.enforcement: inline YAML aliases before conversion`);
    if (isMap(enforcement) && enforcement.get('mode') === 'check') {
      collectEdits(enforcement.get('check', true), `${String(id)}.enforcement.check`, edits);
    }
  });

  let text = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start + edit.start) + edit.text + text.slice(start + edit.end);
  }
  parseInvariantEntries(matter(text).data.invariants);
  return { text, changes: edits.length };
}

function writeCatalog(file: string, source: string): void {
  const state = fs.lstatSync(file);
  if (!state.isFile()) throw new Error('catalog must be a regular file');
  const temp = path.join(path.dirname(file), `.catalog-migration-${randomUUID()}`);
  try {
    fs.writeFileSync(temp, source, { flag: 'wx', mode: state.mode });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function main(): void {
  const [action, file, ...rest] = process.argv.slice(2);
  if (file === undefined || rest.length > 0 || (action !== '--check' && action !== '--write')) {
    throw new Error('usage: tsx tools/migrations/strategos-catalog.ts [--check|--write] PATH');
  }
  try {
    const result = migrateStrategosCatalog(fs.readFileSync(file, 'utf8'));
    if (action === '--write' && result.changes !== 0) writeCatalog(file, result.text);
    process.stdout.write(`${file}: ${result.changes} fileGlob key(s) ${action === '--write' ? 'converted' : 'to convert'}\n`);
    if (action === '--check' && result.changes !== 0) process.exitCode = 1;
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
