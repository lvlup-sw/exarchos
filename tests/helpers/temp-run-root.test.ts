/**
 * The vitest global setup gives each run one canonical temp root (#2027).
 *
 * The first case is the inheritance proof: vitest starts its workers after
 * the global setup, so `os.tmpdir()` in this worker is inside the root. The
 * other cases pin the root and its variables, the parent outside git, the
 * sweep, and the teardown. A refused sweep reports in one line and does not
 * throw.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { isInsideRunRoot, makeTempDir, rmrf } from '../../tools/test-helpers/temp-dir.js';
import setupTempRunRoot, {
  POSIX_FALLBACK_PARENT,
  RUN_ROOT_PREFIX,
  TEMP_VARIABLES,
  TEST_TMP_ROOT_ENV,
  chooseRunRootParent,
  createRunRoot,
  gitEntriesAtOrAbove,
  runRootParents,
  sweepRunRoot,
} from '../../tools/test-helpers/temp-run-root.js';

/** A temp directory whose child `inside` has an empty `.git` directory above it, as a sandbox mount point leaves. */
function insideStrayGit(): { readonly base: string; readonly inside: string; readonly entry: string } {
  const base = makeTempDir('stray-git-');
  const entry = path.join(base, '.git');
  const inside = path.join(base, 'inside');
  fs.mkdirSync(entry);
  fs.mkdirSync(inside);
  return { base, inside, entry };
}

describe('temp run root (#2027)', () => {
  it('TempRunRoot_UnitWorker_TmpdirIsInsideTheRunRoot', () => {
    const runRoot = process.env[TEST_TMP_ROOT_ENV];

    expect(runRoot, 'the global setup did not give this worker a run root').toBeTruthy();
    expect(path.basename(runRoot ?? '').startsWith(RUN_ROOT_PREFIX)).toBe(true);
    expect(fs.realpathSync.native(runRoot ?? '')).toBe(runRoot);
    for (const name of TEMP_VARIABLES) expect(process.env[name], name).toBe(runRoot);
    expect(isInsideRunRoot(os.tmpdir(), runRoot)).toBe(true);
  });

  it('CreateRunRoot_PointsEveryTempVariableAtOneCanonicalRoot', () => {
    const env: NodeJS.ProcessEnv = {};
    const root = createRunRoot(env);
    try {
      expect(fs.statSync(root).isDirectory()).toBe(true);
      expect(fs.realpathSync.native(root)).toBe(root);
      expect(path.dirname(root)).toBe(fs.realpathSync.native(os.tmpdir()));
      expect(path.basename(root).startsWith(RUN_ROOT_PREFIX)).toBe(true);
      for (const name of [...TEMP_VARIABLES, TEST_TMP_ROOT_ENV]) expect(env[name], name).toBe(root);
    } finally {
      rmrf(root);
    }
  });

  /** The run root of this worker is outside git, so a test can make a directory outside git. */
  it('TempRunRoot_UnitWorker_RunRootHasNoGitEntryAtOrAbove', () => {
    expect(gitEntriesAtOrAbove(process.env[TEST_TMP_ROOT_ENV] ?? '')).toEqual([]);
  });

  /** A stray `.git` above the temp directory moves the root to the next candidate. */
  it('ChooseRunRootParent_FirstCandidateInsideGit_PicksTheNextCandidate', () => {
    const stray = insideStrayGit();
    const clean = makeTempDir('clean-parent-');
    try {
      expect(gitEntriesAtOrAbove(stray.inside)).toEqual([stray.entry]);
      expect(chooseRunRootParent([stray.inside, clean])).toBe(fs.realpathSync.native(clean));
    } finally {
      rmrf(stray.base);
      rmrf(clean);
    }
  });

  /** A candidate that does not exist is skipped. */
  it('ChooseRunRootParent_MissingCandidate_IsSkipped', () => {
    const clean = makeTempDir('clean-parent-');
    try {
      expect(chooseRunRootParent([path.join(clean, 'absent'), clean])).toBe(fs.realpathSync.native(clean));
    } finally {
      rmrf(clean);
    }
  });

  /** When every candidate is inside git, the setup fails with one message that names each `.git` entry. */
  it('ChooseRunRootParent_EveryCandidateInsideGit_ThrowsAndNamesEachEntry', () => {
    const first = insideStrayGit();
    const second = insideStrayGit();
    try {
      let message = '';
      try {
        chooseRunRootParent([first.inside, second.inside]);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain(first.entry);
      expect(message).toContain(second.entry);
      expect(message).toContain('TMPDIR');
      expect(message).not.toContain('\n');
    } finally {
      rmrf(first.base);
      rmrf(second.base);
    }
  });

  /** The run root goes under the chosen parent, not under a parent inside git. */
  it('CreateRunRoot_FirstParentInsideGit_CreatesTheRootUnderTheNextParent', () => {
    const stray = insideStrayGit();
    const clean = makeTempDir('clean-parent-');
    try {
      const root = createRunRoot({}, [stray.inside, clean]);
      expect(path.dirname(root)).toBe(fs.realpathSync.native(clean));
    } finally {
      rmrf(stray.base);
      rmrf(clean);
    }
  });

  /** POSIX tries `/var/tmp` after the temp directory. Windows has no second candidate. */
  it('RunRootParents_ThePlatform_GivesTheCandidatesInOrder', () => {
    expect(runRootParents('linux')).toEqual([os.tmpdir(), POSIX_FALLBACK_PARENT]);
    expect(runRootParents('darwin')).toEqual([os.tmpdir(), POSIX_FALLBACK_PARENT]);
    expect(runRootParents('win32')).toEqual([os.tmpdir()]);
  });

  it('SweepRunRoot_RemovesTheRootAndReportsNothing', () => {
    const root = createRunRoot({});
    fs.writeFileSync(path.join(root, 'left.txt'), 'x');

    expect(sweepRunRoot(root)).toBeUndefined();
    expect(fs.existsSync(root)).toBe(false);
  });

  it('SweepRunRoot_RefusedRemove_ReportsTheLeftoversInOneLine', () => {
    const root = createRunRoot({});
    try {
      fs.writeFileSync(path.join(root, 'held.db'), 'x');
      fs.mkdirSync(path.join(root, 'nested'));
      const remove = (): void => {
        throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
      };

      let report: string | undefined;
      expect(() => {
        report = sweepRunRoot(root, remove);
      }).not.toThrow();

      expect(report).toContain(root);
      expect(report).toContain('EBUSY');
      expect(report).toContain('2 entries left');
      expect(report).toContain('held.db');
      expect(report).not.toContain('\n');
    } finally {
      rmrf(root);
    }
  });

  it('SetupTempRunRoot_TeardownRestoresTheVariablesAndRemovesTheRoot', () => {
    const before = new Map([...TEMP_VARIABLES, TEST_TMP_ROOT_ENV].map((name) => [name, process.env[name]]));

    const teardown = setupTempRunRoot();
    const root = process.env[TEST_TMP_ROOT_ENV] ?? '';
    const insideDuringSetup = isInsideRunRoot(os.tmpdir(), root);
    teardown();

    expect(insideDuringSetup).toBe(true);
    expect(root).not.toBe(before.get(TEST_TMP_ROOT_ENV));
    expect(fs.existsSync(root)).toBe(false);
    for (const [name, value] of before) expect(process.env[name], name).toBe(value);
  });
});
