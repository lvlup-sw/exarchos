import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { loadRemitConfig, loadRemitConfigOutcome, walkToRepoRoot } from '../../../src/config/load-remit-config.js';
import { readInvariantsConfig } from '../../../src/architecture/invariants-loader.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';

/**
 * The `dualReaders` tests compare the strict `loadRemitConfig` with the lenient
 * `readInvariantsConfig`. Both read the same `.remit.yml` and must give the same verdict,
 * so a typo cannot turn off governance on one path only.
 */
describe('loadRemitConfig', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'remit-load-cfg-'));
  });

  afterEach(() => {
    try {
      rmrf(tmpRoot);
    } catch {
    }
  });

  it('loadConfig_PresentInWorktree_LoadedFromWorktree', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(worktree, '.remit.yml');
    writeFileSync(cfgPath, 'test: bun test\n', 'utf-8');

    const result = loadRemitConfig(worktree, { findRepoRoot: () => null });
    expect(result).not.toBeNull();
    expect(result?.config.test).toBe('bun test');
    expect(result?.source).toBe(resolve(cfgPath));
  });

  it('loadConfig_AbsentInWorktreePresentInRepoRoot_LoadedFromRepoRoot', () => {
    const repoRoot = join(tmpRoot, 'repo');
    const worktree = join(repoRoot, 'sub', 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(repoRoot, '.remit.yml');
    writeFileSync(cfgPath, 'typecheck: tsc --noEmit\n', 'utf-8');

    const result = loadRemitConfig(worktree, { findRepoRoot: () => repoRoot });
    expect(result).not.toBeNull();
    expect(result?.config.typecheck).toBe('tsc --noEmit');
    expect(result?.source).toBe(resolve(cfgPath));
  });

  it('loadConfig_PresentInBoth_WorktreeWins', () => {
    const repoRoot = join(tmpRoot, 'repo');
    const worktree = join(repoRoot, 'sub', 'wt');
    mkdirSync(worktree, { recursive: true });
    writeFileSync(join(repoRoot, '.remit.yml'), 'test: repo-test\n', 'utf-8');
    const wtCfgPath = join(worktree, '.remit.yml');
    writeFileSync(wtCfgPath, 'test: worktree-test\n', 'utf-8');

    const result = loadRemitConfig(worktree, { findRepoRoot: () => repoRoot });
    expect(result).not.toBeNull();
    expect(result?.config.test).toBe('worktree-test');
    expect(result?.source).toBe(resolve(wtCfgPath));
  });

  it('loadConfig_AbsentInBoth_ReturnsNull', () => {
    const repoRoot = join(tmpRoot, 'repo');
    const worktree = join(repoRoot, 'sub', 'wt');
    mkdirSync(worktree, { recursive: true });

    const result = loadRemitConfig(worktree, { findRepoRoot: () => repoRoot });
    expect(result).toBeNull();
  });

  /**
   * No config file exists. When the worktree is the repo root, the loader must call
   * `findRepoRoot` one time at most.
   */
  it('loadConfig_WorktreeIsRepoRoot_OnlyChecksOnce', () => {
    const repoRoot = join(tmpRoot, 'repo');
    mkdirSync(repoRoot, { recursive: true });

    let callCount = 0;
    const findRepoRoot = (start: string): string => {
      callCount++;
      return repoRoot;
    };

    const result = loadRemitConfig(repoRoot, { findRepoRoot });
    expect(result).toBeNull();
    expect(callCount).toBeLessThanOrEqual(1);
  });

  it('loadConfig_MalformedYaml_ThrowsWithPath', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(worktree, '.remit.yml');
    writeFileSync(cfgPath, 'test: [unterminated\n  bad: : :\n', 'utf-8');

    expect(() => loadRemitConfig(worktree, { findRepoRoot: () => null })).toThrow(
      /Failed to parse \.remit\.yml at .*\.remit\.yml/,
    );
  });

  it('loadConfig_FailsSchema_ThrowsWithFieldErrors', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    writeFileSync(join(worktree, '.remit.yml'), 'unknown_field: x\n', 'utf-8');

    expect(() => loadRemitConfig(worktree, { findRepoRoot: () => null })).toThrow(
      /Invalid \.remit\.yml at .*unknown_field/,
    );
  });

  it('loadConfig_FailsSchema_UnsafeChars_ThrowsWithReason', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    writeFileSync(join(worktree, '.remit.yml'), "test: 'rm -rf /; pytest'\n", 'utf-8');

    expect(() => loadRemitConfig(worktree, { findRepoRoot: () => null })).toThrow(
      /Invalid \.remit\.yml at .*test.*disallowed shell metacharacters/s,
    );
  });

  /**
   * The default root walk starts no process. It finds the root of a `.git` directory.
   * It also finds the root of a linked worktree whose `.git` is a `gitdir:` file.
   * It gives the path that `git rev-parse --show-toplevel` gives, and `GIT_DIR` does not move it.
   */
  it('loadConfig_DefaultWalk_MatchesGitTopLevelForADirectoryAndAGitdirFile', async () => {
    const git = (args: string[]) => promisify(execFile)('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', ...args]);
    const repo = join(tmpRoot, 'repo');
    const deep = join(repo, 'sub', 'deep');
    mkdirSync(deep, { recursive: true });
    await git(['init', '-q', repo]);
    await git(['-C', repo, 'commit', '-q', '--allow-empty', '-m', 'base']);
    const linked = join(tmpRoot, 'linked');
    await git(['-C', repo, 'worktree', 'add', '-q', '-b', 'linked', linked]);
    const linkedDeep = join(linked, 'nested');
    mkdirSync(linkedDeep, { recursive: true });
    writeFileSync(join(repo, '.remit.yml'), 'test: repo-test\n', 'utf-8');
    writeFileSync(join(linked, '.remit.yml'), 'test: linked-test\n', 'utf-8');
    const outside = join(tmpRoot, 'outside');
    mkdirSync(outside);

    const cases: ReadonlyArray<readonly [string, string]> = [[deep, repo], [linkedDeep, linked]];
    for (const [start, root] of cases) {
      const topLevel = (await git(['-C', start, 'rev-parse', '--show-toplevel'])).stdout.trim();
      expect(walkToRepoRoot(start)).toBe(topLevel);
      expect(walkToRepoRoot(start)).toBe(realpathSync(root).replace(/\\/g, '/'));
    }
    expect(loadRemitConfig(deep)?.config.test).toBe('repo-test');
    expect(loadRemitConfig(linkedDeep)?.config.test).toBe('linked-test');
    const priorGitDir = process.env.GIT_DIR;
    process.env.GIT_DIR = join(repo, '.git');
    try {
      expect(walkToRepoRoot(linkedDeep)).toBe(realpathSync(linked).replace(/\\/g, '/'));
    } finally {
      if (priorGitDir === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = priorGitDir;
    }
    expect(walkToRepoRoot(outside) === null || !walkToRepoRoot(outside)?.startsWith(realpathSync(tmpRoot))).toBe(true);
  });

  it('loadConfig_RepoRootResolutionFails_FallsBackToWorktreeOnly', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const result = loadRemitConfig(worktree, { findRepoRoot: () => null });
    expect(result).toBeNull();
  });

  /**
   * `agents:` is a valid project key. Both readers accept the file, and both convert the
   * deprecated `devCatalog` alias into the same `catalogs` registration.
   */
  it('dualReaders_KnownProjectSiblingKey_ValidInvariants_BothAccept', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(worktree, '.remit.yml');
    writeFileSync(
      cfgPath,
      [
        'agents:',
        '  default-model: opus',
        'invariants:',
        '  devCatalog: enabled',
        '',
      ].join('\n'),
      'utf-8',
    );

    const strict = loadRemitConfig(worktree, { findRepoRoot: () => null });
    expect(strict).not.toBeNull();
    expect(strict!.config.invariants?.catalogs).toEqual([
      { path: '.remit/invariants.md', tier: 'dev' },
    ]);
    expect(strict!.deprecations.map((d) => d.key)).toEqual([
      'invariants.devCatalog',
      'agents.default-model',
    ]);

    const lenient = readInvariantsConfig(cfgPath);
    expect(lenient.invariants?.catalogs).toEqual([
      { path: '.remit/invariants.md', tier: 'dev' },
    ]);
  });

  it('loadConfig_InactiveKeys_ReportsEachKeyAndPreservesValues', () => {
    const config = {
      agents: { 'default-model': 'sonnet', models: { implementer: 'opus' }, 'tier-models': { low: 'haiku' } },
      tools: {
        'default-branch': 'trunk', 'commit-style': 'freeform', 'pr-template': 'PR.md',
        'auto-merge': false, 'pr-strategy': 'single',
      },
      plugins: { impeccable: { enabled: false } },
      workflow: { 'max-fix-cycles': 2, phases: { review: { 'human-checkpoint': false } }, 'max-plan-revisions': 3 },
      review: { routing: { 'coderabbit-threshold': 0.5 }, dimensions: { D1: 'warning' } },
      prune: { 'require-dry-run': false },
      checkpoint: { 'enforce-on-wave-dispatch': false },
      handoffLint: { hardFail: false },
      cli: { followPollIntervalMs: 250 },
      hooks: { on: {} },
    };
    writeFileSync(join(tmpRoot, '.remit.yml'), JSON.stringify(config), 'utf-8');

    const loaded = loadRemitConfig(tmpRoot, { findRepoRoot: () => null });

    expect(loaded?.config).toMatchObject(config);
    expect(loaded?.deprecations.map(({ code, key }) => [code, key])).toEqual([
      'agents.default-model', 'agents.models',
      'tools.default-branch', 'tools.commit-style', 'tools.pr-template', 'tools.auto-merge', 'tools.pr-strategy',
      'plugins.impeccable', 'workflow.max-fix-cycles', 'workflow.phases', 'review.routing',
      'prune', 'checkpoint', 'handoffLint', 'cli.followPollIntervalMs', 'hooks.on',
    ].map((key) => ['DEPRECATED_INACTIVE_CONFIG_KEY', key]));
    expect(loaded?.deprecations.find(({ key }) => key === 'workflow.max-fix-cycles')?.message)
      .toContain('escalation.maxIterations');
  });

  /**
   * `agentss` is a typo, so the file is invalid. The strict reader throws, and the lenient
   * reader returns no `invariants` block at all. The control file without the typo shows
   * that the typo causes the empty result.
   */
  it('dualReaders_UnknownSiblingKey_ValidInvariants_BehaveIdentically', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(worktree, '.remit.yml');
    writeFileSync(
      cfgPath,
      [
        'agentss: oops',
        'invariants:',
        '  catalogs:',
        '    - ./team.md',
        '',
      ].join('\n'),
      'utf-8',
    );

    expect(() => loadRemitConfig(worktree, { findRepoRoot: () => null })).toThrow(
      /Invalid \.remit\.yml/,
    );

    const lenient = readInvariantsConfig(cfgPath);
    expect(lenient.invariants).toBeUndefined();

    const okPath = join(worktree, 'ok', '.remit.yml');
    mkdirSync(join(worktree, 'ok'), { recursive: true });
    writeFileSync(
      okPath,
      ['invariants:', '  catalogs:', '    - ./team.md', ''].join('\n'),
      'utf-8',
    );
    expect(readInvariantsConfig(okPath).invariants?.catalogs).toEqual(['./team.md']);
  });

  /**
   * An unknown nested key makes the `invariants` block invalid for both readers. The control
   * file without the key shows that the key causes the empty result.
   */
  it('dualReaders_InvalidInvariantsBlock_BehaveIdentically', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    const cfgPath = join(worktree, '.remit.yml');
    writeFileSync(
      cfgPath,
      ['invariants:', '  catalogs: []', '  bogusKey: true', ''].join('\n'),
      'utf-8',
    );

    expect(() => loadRemitConfig(worktree, { findRepoRoot: () => null })).toThrow(
      /Invalid \.remit\.yml/,
    );

    const lenient = readInvariantsConfig(cfgPath);
    expect(lenient.invariants).toBeUndefined();

    const okPath = join(worktree, 'ok2', '.remit.yml');
    mkdirSync(join(worktree, 'ok2'), { recursive: true });
    writeFileSync(
      okPath,
      ['invariants:', '  catalogs: []', ''].join('\n'),
      'utf-8',
    );
    expect(readInvariantsConfig(okPath).invariants?.catalogs).toEqual([]);
  });

  it('loadConfig_FieldsParsedCorrectly', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(worktree, { recursive: true });
    writeFileSync(
      join(worktree, '.remit.yml'),
      'test: bun test\ntypecheck: tsc --noEmit\ninstall: bun install\n',
      'utf-8',
    );

    const result = loadRemitConfig(worktree, { findRepoRoot: () => null });
    expect(result).not.toBeNull();
    expect(result?.config.test).toBe('bun test');
    expect(result?.config.typecheck).toBe('tsc --noEmit');
    expect(result?.config.install).toBe('bun install');
  });

  /**
   * The outcome reader tags each state of the file. A file that does not load is `invalid` with its path and its error,
   * and never `absent`. The file at the repo root counts as the worktree file does.
   */
  it('loadConfigOutcome_EachStateOfTheFile_IsTagged', () => {
    const worktree = join(tmpRoot, 'wt');
    const repo = join(tmpRoot, 'repo');
    mkdirSync(worktree, { recursive: true });
    mkdirSync(repo, { recursive: true });

    expect(loadRemitConfigOutcome(worktree, { findRepoRoot: () => null })).toEqual({ kind: 'absent' });

    writeFileSync(join(repo, '.remit.yml'), 'notARealKey: true\n', 'utf-8');
    const fromRepoRoot = loadRemitConfigOutcome(worktree, { findRepoRoot: () => repo });
    expect(fromRepoRoot).toMatchObject({ kind: 'invalid', source: resolve(repo, '.remit.yml') });
    expect(fromRepoRoot.kind === 'invalid' ? fromRepoRoot.message : '').toMatch(
      /Invalid \.remit\.yml at .*repo.*notARealKey/s,
    );

    writeFileSync(join(worktree, '.remit.yml'), 'test: [unterminated\n  bad: : :\n', 'utf-8');
    const unparsed = loadRemitConfigOutcome(worktree, { findRepoRoot: () => repo });
    expect(unparsed).toMatchObject({ kind: 'invalid', source: resolve(worktree, '.remit.yml') });
    expect(unparsed.kind === 'invalid' ? unparsed.message : '').toMatch(/Failed to parse \.remit\.yml at /);

    writeFileSync(join(worktree, '.remit.yml'), 'test: bun test\n', 'utf-8');
    const loaded = loadRemitConfigOutcome(worktree, { findRepoRoot: () => repo });
    expect(loaded.kind).toBe('loaded');
    expect(loaded.kind === 'loaded' ? loaded.result.config.test : undefined).toBe('bun test');
  });

  /**
   * A config path that exists and cannot be read is `invalid` with the read error, and never `absent`. A directory in
   * the place of the file gives the read error on each platform.
   */
  it('loadConfigOutcome_FileThatCannotBeRead_IsInvalidWithTheReadError', () => {
    const worktree = join(tmpRoot, 'wt');
    mkdirSync(join(worktree, '.remit.yml'), { recursive: true });

    const outcome = loadRemitConfigOutcome(worktree, { findRepoRoot: () => null });

    expect(outcome).toMatchObject({ kind: 'invalid', source: resolve(worktree, '.remit.yml') });
    expect(outcome.kind === 'invalid' ? outcome.message : '').toMatch(/^Failed to read \.remit\.yml at .*: \S/s);
  });
});
