/**
 * The `node-test` check: run one hidden `node:test` file against the tree.
 *
 * The observer copies the file to the gold directory of the tree and runs it in a child
 * process. A reporter that the observer writes there lists each test by name. A file in
 * the gold directory that the tree brought is replaced, so a tree cannot supply the test.
 * The observer removes the hidden file after the run, so it is on disk only while the test runs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { GOLD_TEST_DIR } from '../schema.js';
import { parseJson, runNode } from './child.js';
import { fail, pass } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';

/** The name of the reporter module inside the gold directory. */
const REPORTER_FILE = 'design-fidelity-reporter.mjs';

/** The name of the file that receives the reporter lines. */
const REPORT_FILE = 'design-fidelity-report.jsonl';

/** The reporter. It writes one JSON line for each test that passed or failed. */
const REPORTER_PROGRAM = `
export default async function* reporter(source) {
  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const data = event.data;
    yield JSON.stringify({
      passed: event.type === 'test:pass',
      name: String(data.name),
      suite: data.details?.type === 'suite',
      skipped: data.skip !== undefined || data.todo !== undefined,
    }) + '\\n';
  }
}
`;

/** One line of the reporter. */
interface ReportLine {
  readonly passed: boolean;
  readonly name: string;
  readonly suite: boolean;
  readonly skipped: boolean;
}

/** Tells if a value is one line of the reporter. */
function isReportLine(value: unknown): value is ReportLine {
  if (typeof value !== 'object' || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line['passed'] === 'boolean' &&
    typeof line['name'] === 'string' &&
    typeof line['suite'] === 'boolean' &&
    typeof line['skipped'] === 'boolean'
  );
}

/** Reads the lines that the reporter wrote. A missing file gives no line. */
function readReport(file: string): ReportLine[] {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map(parseJson)
    .filter(isReportLine);
}

/**
 * Runs the test file of the check in the tree and returns the tests by name. `checkRoot` is the
 * directory of the document that declares the check. A passed suite, a skipped test and the
 * entry that Node writes for the file itself are not passed tests.
 */
export async function observeNodeTest(
  tree: string,
  check: CheckOf<'node-test'>,
  checkRoot: string,
): Promise<ObservationOf<'node-test'>> {
  const source = path.resolve(checkRoot, ...check.file.split('/'));
  if (!fs.existsSync(source)) throw new Error(`the test file ${check.file} of check ${check.id} is absent`);
  const goldDir = path.join(tree, GOLD_TEST_DIR);
  const base = path.basename(check.file);
  const argument = `${GOLD_TEST_DIR}/${base}`;
  const report = path.join(goldDir, REPORT_FILE);
  const reporter = path.join(goldDir, REPORTER_FILE);
  fs.mkdirSync(goldDir, { recursive: true });
  fs.rmSync(path.join(goldDir, base), { recursive: true, force: true });
  fs.rmSync(report, { recursive: true, force: true });
  fs.copyFileSync(source, path.join(goldDir, base));
  fs.writeFileSync(reporter, REPORTER_PROGRAM);
  const pattern = check.testNamePattern === undefined ? [] : [`--test-name-pattern=${check.testNamePattern}`];
  const child = await runNode(
    ['--test', ...pattern, `--test-reporter=${pathToFileURL(reporter).href}`, `--test-reporter-destination=${report}`, argument],
    { cwd: tree, timeoutMs: check.timeoutMs },
  );
  const lines = readReport(report);
  for (const file of [path.join(goldDir, base), reporter, report]) fs.rmSync(file, { recursive: true, force: true });
  const isFileEntry = (line: ReportLine): boolean => line.name === argument || path.basename(line.name) === base;
  const passed = lines.filter((line) => line.passed && !line.suite && !line.skipped && !isFileEntry(line));
  const failed = lines.filter((line) => !line.passed);
  return {
    kind: 'node-test',
    exitCode: child.timedOut ? null : child.exitCode,
    passed: passed.map((line) => line.name).sort(),
    failed: failed.map((line) => (isFileEntry(line) ? argument : line.name)).sort(),
    timedOut: child.timedOut,
  };
}

/** Decides a `node-test` check: exit code 0, no failed test, one passed test or more, and no timeout. */
export function decideNodeTest(observed: ObservationOf<'node-test'>): Decision {
  if (observed.timedOut) return fail('the test run reached its time limit');
  if (observed.failed.length > 0) return fail(`failed: ${observed.failed.join(', ')}`);
  if (observed.exitCode !== 0) return fail(`the test run ended with exit code ${observed.exitCode ?? 'null'}`);
  if (observed.passed.length === 0) return fail('no test passed');
  return pass();
}
