/**
 * Prints the line counts of `src/`, `tests/` and `tools/` at a Git revision, and the two ratios
 * that a size report compares between revisions.
 *
 * Code is a tracked file with a code extension. Data is every other tracked file. The test
 * ratio is test code lines over `src/` TypeScript lines. The tools ratio is tools code lines
 * outside test files over the same denominator. The default revision is `HEAD`.
 *
 * Usage: `node tools/audit/measure-tree-ratio.mjs [revision] [--json]`
 */
import { execFileSync } from 'node:child_process';

/** The extensions that count as code. */
const CODE = /\.(ts|mts|cts|tsx|js|mjs|cjs|sh|ps1|py)$/;

/** A test file by its name, whichever runner runs it. */
const TEST_NAME = /\.(test|spec|bench)\.[cm]?[jt]sx?$|\.test\.sh$/;

/** A declaration file, which holds no runtime code. */
const DECLARATION = /\.d\.[cm]?ts$/;

const args = process.argv.slice(2);
const json = args.includes('--json');
const revision = args.find((arg) => !arg.startsWith('--')) ?? 'HEAD';

const files = execFileSync('git', ['ls-tree', '-r', '-z', '--name-only', revision, '--', 'src', 'tests', 'tools'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
}).split('\0').filter(Boolean);

const batch = execFileSync('git', ['cat-file', '--batch'], {
  input: files.map((file) => `${revision}:${file}\n`).join(''),
  maxBuffer: 1024 * 1024 * 1024,
});

/** The line count of each file, read from one `git cat-file --batch` stream. */
const lines = new Map();
let at = 0;
for (const file of files) {
  const headerEnd = batch.indexOf(0x0a, at);
  const size = Number(batch.subarray(at, headerEnd).toString('utf8').split(' ')[2]);
  const body = batch.subarray(headerEnd + 1, headerEnd + 1 + size);
  let count = 0;
  for (const byte of body) if (byte === 0x0a) count += 1;
  lines.set(file, count);
  at = headerEnd + 1 + size + 1;
}

/** Sums the lines of the files that the predicate accepts. */
const sum = (accept) => [...lines].reduce((total, [file, count]) => (accept(file) ? total + count : total), 0);

const totals = {
  revision: execFileSync('git', ['rev-parse', '--short', revision], { encoding: 'utf8' }).trim(),
  srcTs: sum((f) => f.startsWith('src/') && /\.[cm]?ts$/.test(f) && !DECLARATION.test(f)),
  srcAll: sum((f) => f.startsWith('src/')),
  testsCode: sum((f) => f.startsWith('tests/') && CODE.test(f)),
  testsData: sum((f) => f.startsWith('tests/') && !CODE.test(f)),
  toolsCode: sum((f) => f.startsWith('tools/') && CODE.test(f) && !TEST_NAME.test(f)),
  toolsTests: sum((f) => f.startsWith('tools/') && CODE.test(f) && TEST_NAME.test(f)),
  toolsData: sum((f) => f.startsWith('tools/') && !CODE.test(f)),
};
const ratios = {
  tests: Number((totals.testsCode / totals.srcTs).toFixed(3)),
  tools: Number((totals.toolsCode / totals.srcTs).toFixed(3)),
};

if (json) {
  process.stdout.write(`${JSON.stringify({ ...totals, ratios }, null, 2)}\n`);
} else {
  for (const [key, value] of Object.entries(totals)) process.stdout.write(`${key.padEnd(10)} ${value}\n`);
  process.stdout.write(`ratio tests ${ratios.tests}\nratio tools ${ratios.tools}\n`);
}
