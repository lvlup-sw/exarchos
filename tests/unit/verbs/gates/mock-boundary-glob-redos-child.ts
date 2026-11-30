/**
 * Runs one mock-boundary glob match in this process.
 * The parent test kills this process when the match does not return.
 * The profile load is the same load the gate uses for a committed config.
 */

import { mkdtempSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { resolveVerificationProfile } from '../../../../src/config/verification-profile.js';
import { testPathWellFormednessError } from '../../../../src/workflow/design-record/test-path.js';
import {
  detectMockFindings,
  splitHunks,
} from '../../../../src/verbs/gates/mock-boundary.js';
import type { VerificationProfile } from '../../../../src/workflow/verification/profile.js';

/** The count of double-star slash segments. At this count the JavaScript engine does not return. */
const GLOB_SEGMENTS = 16;

function repeatedGlob(suffix: string): string {
  return `${'**/'.repeat(GLOB_SEGMENTS)}${suffix}`;
}

function repeatedPath(name: string): string {
  return `${'a/'.repeat(GLOB_SEGMENTS)}${name}`;
}

function quoteYaml(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function report(payload: unknown): void {
  writeSync(1, `DONE ${JSON.stringify(payload)}\n`);
}

/** Writes a config the profile accepts, then matches one glob that the input fails. */
function attack(root: string, mode: string): number {
  const ownership = mode === 'ownership';
  const glob = repeatedGlob(ownership ? 'owned.ts' : '*.ts');
  const input = repeatedPath(ownership ? 'nope.ts' : 'nope.js');
  const yaml = ownership
    ? `ownership:\n  firstParty:\n    - ${quoteYaml(glob)}\n`
    : `verification:\n  tests:\n    globs:\n      - ${quoteYaml(glob)}\n`;
  writeFileSync(join(root, '.exarchos.yml'), yaml);

  const profile = resolveVerificationProfile(root);
  const term = ownership ? profile.firstParty : profile.tests.globs;
  if (term.state === 'unresolved') {
    report({ outcome: 'refused', reason: term.reason });
    return 0;
  }
  if (!term.globs.includes(glob)) {
    report({ outcome: 'missing', globs: term.globs });
    return 1;
  }
  writeSync(1, `ACCEPTED ${JSON.stringify({ mode, glob })}\n`);
  return matchAccepted(mode, profile, input);
}

function matchAccepted(mode: string, profile: VerificationProfile, input: string): number {
  const globs = mode === 'ownership'
    ? (profile.firstParty.state === 'resolved' ? profile.firstParty.globs : [])
    : (profile.tests.globs.state === 'resolved' ? profile.tests.globs.globs : []);
  try {
    if (mode === 'ownership') {
      const findings = detectMockFindings(
        [{ path: 'src/a.test.ts', addedLines: [{ line: 1, text: `vi.mock('${input}')` }] }],
        { firstPartyGlobs: globs },
      );
      const flagged = findings.some((finding) => finding.unowned && finding.mockedTarget === input);
      report({ outcome: 'matched', flagged, count: findings.length });
      return flagged ? 0 : 2;
    }
    if (mode === 'test-file') {
      const split = splitHunks([input], { testGlobs: globs });
      const source = split.sourceFiles.includes(input) && !split.testFiles.includes(input);
      report({ outcome: 'matched', source, testFiles: split.testFiles });
      return source ? 0 : 2;
    }
    if (mode === 'test-path') {
      const problem = testPathWellFormednessError(input, [...globs]);
      const missed = problem !== null && problem.includes('no glob');
      report({ outcome: 'matched', problem });
      return missed ? 0 : 2;
    }
    report({ outcome: 'error', message: `unknown mode ${mode}` });
    return 1;
  } catch (err) {
    report({ outcome: 'refused', message: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}

const mode = process.argv[2] ?? '';
const root = mkdtempSync(join(tmpdir(), 'mock-boundary-glob-'));
let code = 1;
try {
  writeSync(1, 'READY\n');
  code = mode === '' ? 1 : attack(root, mode);
} catch (err) {
  report({ outcome: 'error', message: err instanceof Error ? err.message : String(err) });
  code = 1;
} finally {
  rmSync(root, { recursive: true, force: true });
}
process.exit(code);
