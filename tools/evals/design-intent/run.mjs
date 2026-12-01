/** Run the local paired study with a fresh working-tree binary and keep its receipts. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const output = process.argv[2];
if (process.argv.length !== 3 || !output) {
  throw new Error('Usage: npm run eval:design-intent -- <new output directory>');
}
const destination = resolve(output);
mkdirSync(destination);
const rows = join(destination, 'rows');
mkdirSync(rows);

function digest(file) {
  return createHash('sha256').update(readFileSync(join(root, file))).digest('hex');
}

function version(command, args) {
  return execFileSync(command, args, { cwd: root, encoding: 'utf8' }).trim();
}

const corpus = 'tests/evals/design-intent/corpus.json';
const harness = 'tests/process/design-intent-pilot.test.ts';
const scorer = 'tools/evals/design-intent/score.mjs';
const referenceCheck = 'tools/evals/design-intent/check-reference.mjs';
const inputFiles = [corpus, harness, scorer, 'tools/evals/design-intent/run.mjs', referenceCheck,
  'tests/evals/design-intent/blind-reference.json'];
const fingerprints = () => Object.fromEntries(inputFiles.map(file => [file, digest(file)]));
const manifest = {
  schemaVersion: 1,
  started: new Date().toISOString(),
  revision: version('git', ['rev-parse', 'HEAD']),
  productStatus: version('git', ['status', '--porcelain', '--', 'src', 'content', 'tools/release']),
  node: process.version,
  bun: version('bun', ['--version']),
  git: version('git', ['--version']),
  platform: process.platform,
  arch: process.arch,
  inputSha256: fingerprints(),
};
function saveManifest(status) {
  writeFileSync(join(destination, 'manifest.json'), JSON.stringify({ ...manifest, status }, null, 2) + '\n');
}
saveManifest('running');
try {
  execFileSync(process.execPath, ['tools/test-helpers/run-test-files.mjs', harness,
    'tests/process/prepare-settle-profile.test.ts'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, REMIT_EFFICACY_DIR: rows },
  });
  if (JSON.stringify(fingerprints()) !== JSON.stringify(manifest.inputSha256)) {
    throw new Error('Study inputs changed during the run. Use a new directory to repeat it.');
  }
  execFileSync(process.execPath, [referenceCheck, rows, join(destination, 'independent-reference.json')], { cwd: root, stdio: 'inherit' });
  execFileSync(process.execPath, [scorer, rows, join(destination, 'results.md')], { cwd: root, stdio: 'inherit' });
  manifest.finished = new Date().toISOString();
  saveManifest('complete');
  console.log(join(destination, 'results.md'));
} catch (error) {
  saveManifest('incomplete');
  throw error;
}
