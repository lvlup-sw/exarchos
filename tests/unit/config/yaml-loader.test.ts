import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { execFileAsync, isolatedSync } from '../../../tools/test-helpers/spawn.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';
import { toPosix } from '../../../src/utils/paths.js';

describe('loadProjectConfig', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yaml-loader-'));
  });

  afterEach(() => {
    rmrf(tmpDir);
  });

  it('loadProjectConfig_NoFile_ReturnsEmptyConfig', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    const result = loadProjectConfig(tmpDir);
    expect(result).toEqual({});
  });

  it('loadProjectConfig_ValidYaml_ParsesAllSections', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    const yaml = `
review:
  dimensions:
    D1: blocking
    D3: warning
  gates:
    security-scan:
      enabled: true
      blocking: true
workflow:
  skip-phases:
    - plan-review
  max-plan-revisions: 2
agents:
  tier-models:
    low: sonnet
`;
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), yaml, 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result.review?.dimensions?.D1).toBe('blocking');
    expect(result.review?.dimensions?.D3).toBe('warning');
    expect(result.review?.gates?.['security-scan']?.enabled).toBe(true);
    expect(result).not.toHaveProperty('vcs');
    expect(result.workflow?.['skip-phases']).toEqual(['plan-review']);
    expect(result.workflow?.['max-plan-revisions']).toBe(2);
    expect(result.agents?.['tier-models']?.low).toBe('sonnet');
  });

  it('loadProjectConfig_YmlExtension_Loaded', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), 'workflow:\n  max-plan-revisions: 2\n', 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result.workflow?.['max-plan-revisions']).toBe(2);
  });

  it('loadProjectConfig_YamlExtension_Loaded', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    fs.writeFileSync(path.join(tmpDir, '.remit.yaml'), 'workflow:\n  max-plan-revisions: 3\n', 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result.workflow?.['max-plan-revisions']).toBe(3);
  });

  /** The lenient reader keeps valid project sections after strict validation fails. */
  it('loadProjectConfig_UnknownVcsKey_KeptOutOfProjectSections', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), 'vcs:\n  provider: github\nworkflow:\n  max-plan-revisions: 2\n', 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result).not.toHaveProperty('vcs');
    expect(result.workflow?.['max-plan-revisions']).toBe(2);
  });

  it('loadProjectConfig_MalformedYaml_ReturnsEmptyConfig', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), '{{{{invalid yaml: [[[', 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result).toEqual({});
  });

  /**
   * The unknown top-level key `foo` fails strict validation. The loader then parses each section
   * alone and keeps the valid `workflow` section.
   * The warning goes to the structured logger, and this test does not assert it.
   */
  it('loadProjectConfig_InvalidSchema_ReturnsPartialWithWarnings', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    const yaml = `
workflow:
  max-plan-revisions: 2
foo: bar
`;
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), yaml, 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result.workflow?.['max-plan-revisions']).toBe(2);
  });

  /**
   * A removed key fails the full schema, so the reader falls back to one section at a time.
   * Each valid section stays, and only the section that holds the removed key goes.
   */
  it('loadProjectConfig_RemovedKey_KeepsEveryOtherValidSection', async () => {
    const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
    const yaml = `
tools:
  commit-style: conventional
events:
  emission-enforcement: advisory
workflow:
  max-plan-revisions: 2
`;
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), yaml, 'utf-8');
    const result = loadProjectConfig(tmpDir);
    expect(result.events?.['emission-enforcement']).toBe('advisory');
    expect(result.workflow?.['max-plan-revisions']).toBe(2);
    expect(result).not.toHaveProperty('tools');
  });
});

describe('discoverProjectRoot', () => {
  let tmpDir: string;
  const originalEnv = process.env.REMIT_PROJECT_ROOT;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'discover-root-'));
    delete process.env.REMIT_PROJECT_ROOT;
  });

  afterEach(() => {
    rmrf(tmpDir);
    if (originalEnv !== undefined) {
      process.env.REMIT_PROJECT_ROOT = originalEnv;
    } else {
      delete process.env.REMIT_PROJECT_ROOT;
    }
  });

  it('discoverProjectRoot_EnvVar_TakesPrecedence', async () => {
    const { discoverProjectRoot } = await import('../../../src/config/yaml-loader.js');
    process.env.REMIT_PROJECT_ROOT = '/custom/project/root';
    const result = await isolatedSync(() => discoverProjectRoot(tmpDir));
    expect(result).toBe('/custom/project/root');
  });

  it('discoverProjectRoot_WalksUpForYml_FindsRoot', async () => {
    const { discoverProjectRoot } = await import('../../../src/config/yaml-loader.js');
    const childDir = path.join(tmpDir, 'src', 'deep');
    fs.mkdirSync(childDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.remit.yml'), 'workflow:\n  max-plan-revisions: 2\n', 'utf-8');
    const result = await isolatedSync(() => discoverProjectRoot(childDir));
    expect(result).toBe(tmpDir);
  });

  /**
   * The test does not run on Windows. There, `mkdtemp` gives an 8.3 short name and git gives the
   * long name, and `realpathSync` does not reconcile them. Only this path comparison fails there.
   * Git returns the real path with forward slashes, so the expectation uses `realpathSync` and `toPosix`.
   */
  it.skipIf(process.platform === 'win32')('discoverProjectRoot_FallsBackToGitRoot', async () => {
    const { discoverProjectRoot } = await import('../../../src/config/yaml-loader.js');
    const gitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'discover-git-'));
    try {
      await execFileAsync('git', ['init'], { cwd: gitDir });
      const childDir = path.join(gitDir, 'src');
      fs.mkdirSync(childDir, { recursive: true });
      const result = await isolatedSync(() => discoverProjectRoot(childDir));
      expect(result).toBe(toPosix(fs.realpathSync(gitDir)));
    } finally {
      rmrf(gitDir);
    }
  });

  /** The test assumes that no ancestor of the OS temp directory holds a config file or a git repository. */
  it('discoverProjectRoot_NothingFound_UsesCwd', async () => {
    const { discoverProjectRoot } = await import('../../../src/config/yaml-loader.js');
    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'discover-isolated-'));
    try {
      const result = await isolatedSync(() => discoverProjectRoot(isolatedDir));
      expect(result).toBe(isolatedDir);
    } finally {
      rmrf(isolatedDir);
    }
  });

  /**
   * Two readers with `.strict()` schemas read `.remit.yml`. The loader validates against the
   * merged schema. A key of the other reader, such as the top-level `mutation`, must not degrade the
   * file to section parsing.
   */
  describe('reconciled full-config validation', () => {
    /**
     * `events` is not in the `SECTION_KEYS` fallback list, so it survives only when full
     * validation passes. The fallback also recovers `agents`, so `agents` alone proves nothing.
     * The `test` key of the other reader stays out of the project slice.
     */
    it('loadProjectConfig_ForeignReaderKey_ValidatesWithoutDegrading', async () => {
      const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
      fs.writeFileSync(
        path.join(tmpDir, '.remit.yml'),
        [
          'test: npm run test:run',
          'agents:',
          '  tier-models:',
          '    low: sonnet',
          'events:',
          '  emission-enforcement: advisory',
        ].join('\n'),
        'utf-8',
      );

      const config = loadProjectConfig(tmpDir);

      expect(config.events?.['emission-enforcement']).toBe('advisory');
      expect(config.agents?.['tier-models']?.low).toBe('sonnet');
      expect(config).not.toHaveProperty('test');
    });

    /**
     * An unknown key must still fail full validation. The loader then falls back to section parsing:
     * `agents` survives and the typo does not.
     * The project slice of a valid file also omits an unknown key, so these assertions hold on both paths.
     */
    it('loadProjectConfig_GenuineTypo_StillRejected', async () => {
      const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
      fs.writeFileSync(
        path.join(tmpDir, '.remit.yml'),
        ['nonsenseKey: 1', 'agents:', '  tier-models:', '    low: sonnet'].join('\n'),
        'utf-8',
      );

      const config = loadProjectConfig(tmpDir);

      expect(config.agents?.['tier-models']?.low).toBe('sonnet');
      expect(config).not.toHaveProperty('nonsenseKey');
    });

    /**
     * The committed config of this repository must pass full validation. `invariants` is not in the
     * `SECTION_KEYS` fallback list, so its presence proves that.
     */
    it('loadProjectConfig_RepoOwnConfig_ValidatesCleanly', async () => {
      const { loadProjectConfig } = await import('../../../src/config/yaml-loader.js');
      const repoRoot = path.resolve(__dirname, '../../..');
      const config = loadProjectConfig(repoRoot);
      expect(config.invariants).toBeDefined();
      expect(config.verification).toBeDefined();
    });
  });
});
