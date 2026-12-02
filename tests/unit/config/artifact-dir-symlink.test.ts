/**
 * The artifact directory against real filesystem state. The tests build real symlinks, so
 * the operating system decides each expectation, not a mock of `realpathSync`.
 *
 * A stored path must be POSIX-normalized. A missing directory must not change
 * `_meta.workflowExists`: existence is the answer of the event projection, never of a
 * filesystem stat.
 *
 * @oracle-sources: ../../../src/config/artifacts.ts, real-filesystem-symlink-state
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { EventStore } from '../../../src/events/store.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import { handleViewInspect } from '../../../src/projections/views/lifecycle/inspect.js';
import { resolveArtifactDirs } from '../../../src/config/artifacts.js';
import type { ToolResult } from '../../../src/format.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

let tempDir: string;
let repoRoot: string;
let stateDir: string;
let store: EventStore;

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'artifact-dir-symlink-'));
  repoRoot = path.join(tempDir, 'repo');
  stateDir = path.join(tempDir, 'state');
  await mkdir(repoRoot, { recursive: true });
  await mkdir(stateDir, { recursive: true });
  store = new EventStore(stateDir);
});

/** A failed `close` must not stop the removal of the temp directory. */
afterEach(async () => {
  try {
    store.close();
  } catch {
  }
  await rmrfAsync(tempDir);
});

describe('ArtifactDir_WindowsSeparators_IsStoredPosixNormalized', () => {
  it('normalizes backslash-authored config to the POSIX storage form (INV-16)', () => {
    const dirs = resolveArtifactDirs({
      'spec-dir': 'docs\\specs',
      'legacy-design-dir': 'docs\\designs',
    });
    expect(dirs.specDir).toBe('docs/specs/');
    expect(dirs.legacyDesignDir).toBe('docs/designs/');
    expect(dirs.specDir).not.toContain('\\');
  });
});

describe('ArtifactDir_MissingDirectory_DoesNotAffectWorkflowExistence', () => {
  it('a tracked workflow still reports workflowExists with NO artifact directory on disk', async () => {
    const featureId = 'missing-dir-feature';
    await store.append(featureId, {
      type: 'workflow.started',
      data: { featureId, workflowType: 'refactor' },
    });
    await expect(readdir(path.join(repoRoot, 'docs')).catch(() => 'absent')).resolves.toBe(
      'absent',
    );

    const result = await withCwd(repoRoot, () =>
      handleViewInspect({ featureId }, { eventStore: store, stateDir } as unknown as DispatchContext),
    );

    expect(result.success).toBe(true);
    expect(metaOf(result)['workflowExists']).toBe(true);
  });

  it('a never-started feature reports workflowExists:false even WITH the directory present', async () => {
    await mkdir(path.join(repoRoot, 'docs', 'specs'), { recursive: true });
    await writeFile(
      path.join(repoRoot, 'docs', 'specs', '2026-08-11-not-a-workflow.md'),
      '# spec\n',
      'utf-8',
    );

    const result = await handleViewInspect({ featureId: 'never-initialized-feature' }, { eventStore: store, stateDir } as unknown as DispatchContext);

    expect(result.success).toBe(true);
    expect(metaOf(result)['workflowExists']).toBe(false);
  });

  it('a dangling symlinked artifact directory does not change the verdict', async () => {
    const featureId = 'dangling-dir-feature';
    await store.append(featureId, {
      type: 'workflow.started',
      data: { featureId, workflowType: 'refactor' },
    });
    await mkdir(path.join(repoRoot, 'docs'), { recursive: true });
    await symlink(path.join(tempDir, 'gone'), path.join(repoRoot, 'docs', 'specs'), 'dir');

    const result = await handleViewInspect({ featureId }, { eventStore: store, stateDir } as unknown as DispatchContext);
    expect(metaOf(result)['workflowExists']).toBe(true);
  });
});


/**
 * Runs `fn` with the process rooted at `dir`. It uses a real `chdir`, not a `cwd()` stub,
 * so a filesystem probe by any route lands in `dir`. Without the `chdir`, the handler never
 * sees the test repository, and the test passes for the wrong reason.
 */
async function withCwd<T>(dir: string, fn: () => Promise<T>): Promise<T> {
  const previous = process.cwd();
  process.chdir(dir);
  try {
    return await fn();
  } finally {
    process.chdir(previous);
  }
}

/** Returns `_meta` of a `ToolResult`, and fails when it is absent. */
function metaOf(result: ToolResult): Record<string, unknown> {
  const meta = (result as { _meta?: unknown })._meta;
  expect(meta, 'handler returned no _meta').toBeDefined();
  return meta as Record<string, unknown>;
}
