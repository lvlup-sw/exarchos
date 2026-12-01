/**
 * The `manifest` check: read one JSON path of a manifest of the tree.
 *
 * The observer parses the file. The predicate walks the path through the objects of the
 * content. It never searches the text, so a name in another field does not pass.
 */
import fs from 'node:fs';
import path from 'node:path';

import { parseJson } from './child.js';
import { fail, pass, undecided } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { deepEqual, show } from './json.js';

/** Reads and parses the manifest that the check names. A missing file and a file that is not JSON give `content: null`. */
export function observeManifest(tree: string, check: CheckOf<'manifest'>): ObservationOf<'manifest'> {
  const file = path.resolve(tree, ...check.file.split('/'));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return { kind: 'manifest', file: check.file, content: null };
  const content = parseJson(fs.readFileSync(file, 'utf8'));
  return { kind: 'manifest', file: check.file, content: content === undefined ? null : (content as ObservationOf<'manifest'>['content']) };
}

/** Walks a path through the objects of a value. Returns `undefined` when the walk does not end on a value. */
function walk(content: unknown, steps: readonly string[]): unknown {
  let current: unknown = content;
  for (const step of steps) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    if (!Object.hasOwn(current, step)) return undefined;
    current = (current as Record<string, unknown>)[step];
  }
  return current;
}

/** Decides a `manifest` check on one recorded manifest. A record of another file gives `error`. */
export function decideManifest(check: CheckOf<'manifest'>, observed: ObservationOf<'manifest'>): Decision {
  if (observed.file !== check.file) return undecided(`the observation holds ${observed.file}, and the check reads ${check.file}`);
  const value = walk(observed.content, check.path);
  const where = `${check.file} at ${check.path.join('.')}`;
  if (check.expect.is === 'present') return value === undefined ? fail(`${where} is absent`) : pass();
  if (check.expect.is === 'absent') return value === undefined ? pass() : fail(`${where} is present: ${show(value)}`);
  if (value === undefined) return fail(`${where} is absent, expected ${show(check.expect.value)}`);
  return deepEqual(value, check.expect.value) ? pass() : fail(`${where} is ${show(value)}, expected ${show(check.expect.value)}`);
}
