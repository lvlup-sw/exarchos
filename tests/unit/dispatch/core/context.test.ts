import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

describe('initializeContext', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'context-test-'));
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
  });

  it('InitializeContext_CreatesEventStore_ConfiguresModules', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const ctx = await initializeContext(tmpDir);

    expect(ctx.stateDir).toBe(tmpDir);
    expect(ctx.eventStore).toBeDefined();
    expect(ctx.eventStore.dir).toBe(tmpDir);
    expect(typeof ctx.enableTelemetry).toBe('boolean');
  });

  it('InitializeContext_WithBackend_PassesBackendToEventStore', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const { InMemoryBackend } = await import('../../../../src/storage/memory-backend.js');
    const backend = new InMemoryBackend();
    await backend.initialize();

    const ctx = await initializeContext(tmpDir, { backend });

    expect(ctx.stateDir).toBe(tmpDir);
    expect(ctx.eventStore).toBeDefined();
  });

  /**
   * `ctx.storage` is the same backend instance that the caller opened. A second
   * instance does not share connection state with the `EventStore`.
   */
  it('Lifecycle_Start_ConstructsStorageAndPassesViaContext', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const { InMemoryBackend } = await import('../../../../src/storage/memory-backend.js');
    const backend = new InMemoryBackend();
    await backend.initialize();

    const ctx = await initializeContext(tmpDir, { backend });

    expect(ctx.storage).toBeDefined();
    expect(ctx.storage).toBe(backend);
  });

  /**
   * With no injected backend, `storage` stays undefined. A context that builds
   * its own backend hides a caller that did not initialize one.
   */
  it('Lifecycle_Start_NoBackend_StorageUndefined', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const ctx = await initializeContext(tmpDir);

    expect(ctx.storage).toBeUndefined();
  });

  it('InitializeContext_NoProjectRoot_ConfigUndefined', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const ctx = await initializeContext(tmpDir);

    expect(ctx.config).toBeUndefined();
  });

  /**
   * Each dispatch context carries a capability resolver. By default it reports
   * `anthropic_native_caching` and the process grants. The resolver is a closed
   * allowlist, so it does not report an unknown capability.
   */
  it('InitializeContext_DefaultResolver_ReportsAnthropicNativeCaching', async () => {
    const prior = process.env.EXARCHOS_DISABLE_CACHE_HINTS;
    delete process.env.EXARCHOS_DISABLE_CACHE_HINTS;
    try {
      const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
      const ctx = await initializeContext(tmpDir);
      expect(ctx.capabilityResolver).toBeDefined();
      expect(ctx.capabilityResolver!.has('anthropic_native_caching')).toBe(true);
      expect(ctx.capabilityResolver!.has('fs:write')).toBe(true);
      expect(ctx.capabilityResolver!.has('shell:exec')).toBe(true);
      expect(ctx.capabilityResolver!.has('made_up_capability')).toBe(false);
    } finally {
      if (prior === undefined) {
        delete process.env.EXARCHOS_DISABLE_CACHE_HINTS;
      } else {
        process.env.EXARCHOS_DISABLE_CACHE_HINTS = prior;
      }
    }
  });

  /**
   * `EXARCHOS_DISABLE_CACHE_HINTS=1` drops the cache-hint token only. The process
   * grants stay, so dispatch still admits an action that declares its needs.
   */
  it('InitializeContext_DisableCacheHintsEnv_DropsCacheHintKeepsProcessGrant', async () => {
    const prior = process.env.EXARCHOS_DISABLE_CACHE_HINTS;
    process.env.EXARCHOS_DISABLE_CACHE_HINTS = '1';
    try {
      const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
      const ctx = await initializeContext(tmpDir);
      expect(ctx.capabilityResolver).toBeDefined();
      expect(ctx.capabilityResolver!.has('anthropic_native_caching')).toBe(false);
      expect(ctx.capabilityResolver!.has('fs:write')).toBe(true);
      expect(ctx.capabilityResolver!.list()).not.toContain('anthropic_native_caching');
      expect(ctx.capabilityResolver!.list().length).toBeGreaterThan(0);
    } finally {
      if (prior === undefined) {
        delete process.env.EXARCHOS_DISABLE_CACHE_HINTS;
      } else {
        process.env.EXARCHOS_DISABLE_CACHE_HINTS = prior;
      }
    }
  });

  /** Startup is data-only. The executable configuration file writes a marker when something evaluates it. */
  it('InitializeContext_WithExecutableConfig_DoesNotEvaluateIt', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-proj-'));
    const marker = path.join(projectRoot, 'evaluated');
    await fs.writeFile(
      path.join(projectRoot, 'exarchos.config.js'),
      `import { writeFileSync } from 'node:fs';
      writeFileSync(${JSON.stringify(marker)}, 'evaluated');
      export default {
        workflows: {
          deploy: {
            phases: ['build', 'ship'],
            initialPhase: 'build',
            transitions: [{ from: 'build', to: 'ship', event: 'done' }],
          },
        },
      };`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.config).toEqual({});
      await expect(fs.access(marker)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  it('InitializeContext_WithProjectRootNoConfig_ConfigEmpty', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-empty-'));

    const ctx = await initializeContext(tmpDir, { projectRoot });

    expect(ctx.config).toEqual({});

    await rmrfAsync(projectRoot);
  });

  /** The context carries no field of the retired verifier host, with or without a project root. */
  it('InitializeContext_AnyProjectRoot_CarriesNoVerifierConnector', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-host-'));

    try {
      expect(Object.keys(await initializeContext(tmpDir))).not.toContain('verificationHost');
      expect(Object.keys(await initializeContext(tmpDir, { projectRoot }))).not.toContain('verificationHost');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  /** An executable configuration file or configured event hooks give one warning on the startup logger. */
  it('InitializeContext_ExecutableConfigOrHooks_LogsOneMigrationFinding', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const { logger } = await import('../../../../src/logger.js');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const clean = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-clean-'));
    const both = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-both-'));
    await fs.writeFile(path.join(both, 'exarchos.config.ts'), 'throw new Error("evaluated");\n');
    await fs.writeFile(path.join(both, '.exarchos.yml'), 'hooks:\n  on:\n    workflow.transition:\n      - command: echo hi\n');

    try {
      await initializeContext(tmpDir, { projectRoot: clean });
      expect(warn).not.toHaveBeenCalled();
      await initializeContext(tmpDir, { projectRoot: both });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]).toEqual([
        expect.objectContaining({ finding: 'executable-configuration-retired', files: ['exarchos.config.ts'], hookEvents: ['workflow.transition'] }),
        expect.stringContaining('.exarchos/workflows/'),
      ]);
    } finally {
      warn.mockRestore();
      await rmrfAsync(clean);
      await rmrfAsync(both);
    }
  });
});

describe('initializeContext — projectConfig (YAML)', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'context-yaml-'));
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
  });

  /** The YAML file overrides D3 and the VCS provider. D1 keeps its default. */
  it('initializeContext_WithProjectRoot_LoadsProjectConfig', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-yaml-'));
    await fs.writeFile(
      path.join(projectRoot, '.exarchos.yml'),
      `review:\n  dimensions:\n    D3: warning\ntools:\n  default-branch: trunk\n`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.projectConfig).toBeDefined();
      expect(ctx.projectConfig!.review.dimensions.D3.severity).toBe('warning');
      expect(ctx.projectConfig!.review.dimensions.D1.severity).toBe('blocking');
      expect(ctx.projectConfig!.tools.defaultBranch).toBe('trunk');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  it('initializeContext_NoYml_ProjectConfigIsDefaults', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-noml-'));

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.projectConfig).toBeDefined();
      expect(ctx.projectConfig!.review.dimensions.D1.severity).toBe('blocking');
      expect('vcs' in ctx.projectConfig!).toBe(false);
      expect(ctx.projectConfig!.workflow.maxFixCycles).toBe(3);
      expect(ctx.projectConfig!.tools.commitStyle).toBe('conventional');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  /** The project root holds a YAML config and a JS config. The context loads the YAML config and evaluates no JS config. */
  it('initializeContext_ProjectConfigBeforeExarchosConfig', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-order-'));
    await fs.writeFile(
      path.join(projectRoot, '.exarchos.yml'),
      `tools:\n  commit-style: freeform\n`,
    );
    await fs.writeFile(
      path.join(projectRoot, 'exarchos.config.js'),
      `export default { workflows: { test: { phases: ['a'], initialPhase: 'a', transitions: [] } } };`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.projectConfig).toBeDefined();
      expect(ctx.projectConfig!.tools.commitStyle).toBe('freeform');
      expect(ctx.config).toEqual({});
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  /**
   * A stub replaces the workflow handler and captures the context. Dispatch
   * validates the action name and its schema before it calls the handler, and
   * the `describe` schema accepts an empty payload.
   */
  it('dispatch_ProjectConfig_PassedToHandlers', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const { COMPOSITE_HANDLERS, dispatch } = await import('../../../../src/dispatch/core/dispatch.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-dispatch-'));
    await fs.writeFile(
      path.join(projectRoot, '.exarchos.yml'),
      `tools:\n  default-branch: release\n`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.projectConfig).toBeDefined();
      expect(ctx.projectConfig!.tools.defaultBranch).toBe('release');

      let receivedCtx: unknown;
      const spy = async (_args: Record<string, unknown>, c: typeof ctx) => {
        receivedCtx = c;
        return { success: true as const, data: { ok: true } };
      };
      const original = (COMPOSITE_HANDLERS as Record<string, unknown>)['exarchos_workflow'];
      (COMPOSITE_HANDLERS as Record<string, unknown>)['exarchos_workflow'] = spy;

      try {
        await dispatch('exarchos_workflow', { action: 'describe' }, ctx);
        const capturedCtx = receivedCtx as typeof ctx;
        expect(capturedCtx.projectConfig).toBeDefined();
        expect(capturedCtx.projectConfig!.tools.defaultBranch).toBe('release');
      } finally {
        (COMPOSITE_HANDLERS as Record<string, unknown>)['exarchos_workflow'] = original;
      }
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  /** Startup with a project root builds no VCS provider, and the context holds no `vcsProvider` key. */
  it('initializeContext_WithProjectRoot_BuildsNoVcsProvider', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-vcs-'));

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(Object.keys(ctx)).not.toContain('vcsProvider');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  /** A file with the retired `vcs` key still loads. The project config holds no `vcs` field, and startup builds no provider. */
  it('initializeContext_WithGitLabConfig_VcsKeyLoadsWithoutProvider', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-vcs-gl-'));
    await fs.writeFile(
      path.join(projectRoot, '.exarchos.yml'),
      `vcs:\n  provider: gitlab\n`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(ctx.projectConfig).toBeDefined();
      expect('vcs' in ctx.projectConfig!).toBe(false);
      expect(Object.keys(ctx)).not.toContain('vcsProvider');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });

  it('initializeContext_NoProjectRoot_VcsProviderUndefined', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const ctx = await initializeContext(tmpDir);

    expect(Object.keys(ctx)).not.toContain('vcsProvider');
  });

  /** With a project root, startup loads the YAML config and applies its durability before the first append. */
  it('InitializeContext_WithProjectRoot_AppliesDurabilityWithoutVcsProvider', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');
    const { EventStore } = await import('../../../../src/events/store.js');
    const durability = vi.spyOn(EventStore.prototype, 'setStorageDurability');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-novcs-'));
    await fs.writeFile(
      path.join(projectRoot, '.exarchos.yml'),
      `storage:\n  synchronous: full\ntools:\n  commit-style: freeform\n`,
    );

    try {
      const ctx = await initializeContext(tmpDir, { projectRoot });

      expect(durability).toHaveBeenCalledWith('full');
      expect(ctx.projectConfig?.storage.synchronous).toBe('full');
      expect(ctx.projectConfig?.tools.commitStyle).toBe('freeform');
      expect(ctx.config).toEqual({});
      expect(Object.keys(ctx)).not.toContain('vcsProvider');
    } finally {
      durability.mockRestore();
      await rmrfAsync(projectRoot);
    }
  });

  /** The context carries no hook runner, with or without a project root. */
  it('initializeContext_WithProjectRoot_HasNoHookRunner', async () => {
    const { initializeContext } = await import('../../../../src/dispatch/core/context.js');

    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ctx-hook-'));

    try {
      expect(Object.keys(await initializeContext(tmpDir, { projectRoot }))).not.toContain('hookRunner');
      expect(Object.keys(await initializeContext(tmpDir))).not.toContain('hookRunner');
    } finally {
      await rmrfAsync(projectRoot);
    }
  });
});

const IMPLEMENTING_ONLY_TOPOLOGY = `
phases:
  implementing:
    staleness:
      expectedMaxDwellMinutes: 60
      freshnessRequires: all
      signals:
        - name: lastActivity
          thresholdMinutes: 60
`;
