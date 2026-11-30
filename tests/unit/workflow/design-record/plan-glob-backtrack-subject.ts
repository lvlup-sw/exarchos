/**
 * Runs one plan-glob checker in a process the suite can kill.
 * The parent passes the case name and the repeat count.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadExarchosConfigOutcome } from '../../../../src/config/load-exarchos-config.js';
import { matchesTestName, resolveVerificationProfile } from '../../../../src/config/verification-profile.js';
import { readDesignRecordAt } from '../../../../src/workflow/design-record/read.js';
import {
  evaluatePlanCoverage,
  evaluatePlanDecomposition,
  evaluatePlanTestPaths,
} from '../../../../src/workflow/design-record/plan-checks.js';
import { detectMockFindings, splitHunks } from '../../../../src/verbs/gates/mock-boundary.js';
import type { VerificationProfile } from '../../../../src/workflow/verification/profile.js';

const caseName = process.argv[2];
const repeats = Number(process.argv[3]);

if (!Number.isInteger(repeats) || repeats < 1) {
  throw new Error(`repeat count must be a positive integer, received ${process.argv[3]}`);
}

const glob = `${'**/'.repeat(repeats)}*.nomatch`;
const unmatchedPath = `${Array.from({ length: repeats + 4 }, () => 'aa').join('/')}.ts`;

function report(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function checkout(yaml: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'plan-glob-'));
  await writeFile(path.join(root, '.exarchos.yml'), yaml);
  return root;
}

function quoted(value: string): string {
  return JSON.stringify(value);
}

async function profileOf(root: string): Promise<VerificationProfile> {
  const outcome = loadExarchosConfigOutcome(root, { findRepoRoot: () => root });
  return resolveVerificationProfile(root, { loadConfig: () => outcome });
}

async function planCase(): Promise<void> {
  const root = await checkout(`verification:\n  tests:\n    globs:\n      - ${quoted(glob)}\n`);
  try {
    await mkdir(path.join(root, 'docs'));
    const plan = {
      version: 1,
      requirements: ['DR-1'],
      tasks: [{
        id: 'T-01',
        title: 'Touch one file',
        implements: ['DR-1'],
        blockedBy: [],
        files: ['src/app.ts'],
        testFiles: [unmatchedPath],
        riskTier: 'low',
        boundaryTouching: false,
        testLayer: 'unit',
        acceptance: ['The file stays in scope.'],
        instructions: 'Edit the file.',
        parallelizable: false,
      }],
    };
    const markdown = [
      '## Design & Rationale',
      '### DR-1: One change',
      '',
      'Keep the change local.',
      '',
      '```exarchos-plan-v1',
      JSON.stringify(plan),
      '```',
      '',
    ].join('\n');
    await writeFile(path.join(root, 'docs/plan.md'), markdown);
    const read = await readDesignRecordAt(root, 'docs/plan.md');
    if (read.kind !== 'typed') {
      report({ phase: 'refused', where: 'design-record', detail: read.kind === 'invalid' ? read.message : read.kind });
      return;
    }
    const coverage = evaluatePlanCoverage(read.snapshot);
    const decomposition = evaluatePlanDecomposition(read.snapshot);
    if (!coverage.passed || !decomposition.passed) {
      report({
        phase: 'blocked',
        coverage: coverage.passed,
        decomposition: decomposition.passed,
        findings: [...coverage.findings, ...decomposition.findings].map((finding) => finding.message),
      });
      process.exitCode = 2;
      return;
    }
    const profile = await profileOf(root);
    const result = evaluatePlanTestPaths(read.snapshot, profile);
    report({ phase: 'done', ok: result.passed === false });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function splitCase(): Promise<void> {
  const root = await checkout(`verification:\n  tests:\n    globs:\n      - ${quoted(glob)}\n`);
  try {
    const profile = await profileOf(root);
    const globs = profile.tests.globs;
    if (globs.state !== 'resolved' || !globs.globs.includes(glob)) {
      report({ phase: 'refused', where: 'tests.globs' });
      return;
    }
    const result = splitHunks([unmatchedPath], { testGlobs: globs.globs });
    report({ phase: 'done', ok: !result.testFiles.includes(unmatchedPath) });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function ownerCase(): Promise<void> {
  const root = await checkout(
    `verification:\n  tests:\n    globs:\n      - ${quoted('**/*.test.ts')}\nownership:\n  firstParty:\n    - ${quoted(glob)}\n`,
  );
  try {
    const profile = await profileOf(root);
    const firstParty = profile.firstParty;
    if (firstParty.state !== 'resolved' || !firstParty.globs.includes(glob)) {
      report({ phase: 'refused', where: 'firstParty' });
      return;
    }
    const findings = detectMockFindings(
      [{ path: 'src/app.test.ts', addedLines: [{ line: 1, text: `vi.mock('${unmatchedPath}')` }] }],
      { firstPartyGlobs: firstParty.globs, testGlobs: ['**/*.test.ts'] },
    );
    report({
      phase: 'done',
      ok: findings.some((finding) => finding.mockedTarget === unmatchedPath && finding.unowned),
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function nameCase(): void {
  report({ phase: 'done', ok: matchesTestName(unmatchedPath, [glob]) === false });
}

switch (caseName) {
  case 'plan':
    await planCase();
    break;
  case 'split':
    await splitCase();
    break;
  case 'owner':
    await ownerCase();
    break;
  case 'name':
    nameCase();
    break;
  default:
    throw new Error(`unknown case ${caseName}`);
}
