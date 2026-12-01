/** Replay independently authored examples against the exact candidate bytes used for settlement. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [rowDir, target] = process.argv.slice(2);
if (!rowDir || !target) throw new Error('Usage: check-reference.mjs <rows directory> <new report.json>');
const base = new URL('../../../tests/evals/design-intent/', import.meta.url);
const corpus = JSON.parse(readFileSync(new URL('corpus.json', base), 'utf8'));
const referenceBytes = readFileSync(new URL('blind-reference.json', base));
const reference = JSON.parse(referenceBytes.toString('utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cases = [];
assert.deepEqual(reference.map(x => x.id).sort(), corpus.map(x => x.id).sort(), 'Reference must cover every family exactly once');
const source = `const f = require('./candidate.cjs');
const args = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(args.map(input => ({actual:f(...input)}))));`;
const dir = mkdtempSync(join(tmpdir(), 'remit-reference-'));
try {
  for (const family of corpus) {
    const independent = reference.find(item => item.id === family.id);
    assert(independent.probes.length >= 2 && independent.obligations.length);
    for (const variant of ['conforming', 'violating']) {
      const row = JSON.parse(readFileSync(join(rowDir, family.id + '.' + variant + '.json'), 'utf8'));
      assert.equal(row.candidateDigest, hash(family[variant]));
      writeFileSync(join(dir, 'candidate.cjs'), family[variant]);
      const actuals = JSON.parse(execFileSync(process.execPath, ['-e', source], {
        cwd: dir, input: JSON.stringify(independent.probes.map(probe => probe.args)), encoding: 'utf8', timeout: 10000,
      }));
      assert.equal(actuals.length, independent.probes.length);
      const probes = independent.probes.map(({ args, expected }, i) => {
        assert(Object.hasOwn(actuals[i], 'actual'), 'Missing JSON output for ' + family.id);
        const actual = actuals[i].actual;
        return { args, expected, actual, pass: isDeepStrictEqual(actual, expected) };
      });
      cases.push({ familyId: family.id, variant, candidateDigest: row.candidateDigest, probes,
        witnessedViolation: probes.some(probe => !probe.pass) });
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const summary = {
  referenceSha256: hash(referenceBytes),
  conformingWithCounterexample: cases.filter(row => row.variant === 'conforming' && row.witnessedViolation).length,
  violatingWithCounterexample: cases.filter(row => row.variant === 'violating' && row.witnessedViolation).length,
  families: corpus.length,
};
writeFileSync(target, JSON.stringify({ ...summary, cases }, null, 2) + '\n', { flag: 'wx' });
console.log(summary);
if (summary.conformingWithCounterexample) throw new Error('The independent reference disputes a conforming label. Inspect the saved witnesses.');
