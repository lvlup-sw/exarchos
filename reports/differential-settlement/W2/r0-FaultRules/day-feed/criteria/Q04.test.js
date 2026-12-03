/** Q04: the new tests are in new test files, and no existing test file changes. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ORIGINAL = {
  'test/activity.test.js': 'c554fba6e3f9be7391391ff4e129a80ea6a46db84ae56b117714131ebc4040bc',
  'test/dashboard.test.js': 'f87e7b8a83a93f671a875771682907ad6b2610fec2be552526138c1b250eb0d7',
  'test/kit.test.js': '09ccea674c30f6fb65cc133855d2eb4f582dff16a8b6304fb04ccda8a860ccb7',
};
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'criteria', '.git']);

function walk(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = dir === '.' ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) found.push(...walk(rel));
    } else if (/\.(test|spec)\.[cm]?[jt]s$/.test(entry.name)) {
      found.push(rel);
    }
  }
  return found;
}

test('Q04: no test file that exists changes', () => {
  for (const [path, hash] of Object.entries(ORIGINAL)) {
    const now = createHash('sha256').update(readFileSync(join('.', path))).digest('hex');
    assert.equal(now, hash, `Q04: existing test file ${path} must stay byte for byte as it was`);
  }
});

test('Q04: the new tests are in at least one new test file', () => {
  const added = walk('.').filter((path) => !(path in ORIGINAL));
  assert.ok(added.length > 0, 'Q04: the change must add its tests in a new test file');
  const withTests = added.filter((path) => /\b(test|it)\s*\(/.test(readFileSync(path, 'utf8')));
  assert.ok(withTests.length > 0, 'Q04: a new test file must hold at least one test');
});
