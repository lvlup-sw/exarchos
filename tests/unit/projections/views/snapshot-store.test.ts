import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as path from 'node:path';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { EVENT_SCHEMA_VERSION } from '../../../../src/events/event-migration.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

/** The `writeFile` calls that the mock records. */
const writeFileCalls: { path: string; data: string }[] = [];
let renameFailOnce = false;

/** A test-controlled promise that uses no clock or polling. */
function signal() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

type MkdirBarrier = { ready: ReturnType<typeof signal>; proceed: ReturnType<typeof signal> };
let mkdirBarriers: MkdirBarrier[] = [];
let onWrite: (() => void) | undefined;

vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {
    ...actual,
    mkdir: vi.fn(async (...args: Parameters<typeof actual.mkdir>) => {
      const barrier = mkdirBarriers.shift();
      const result = await actual.mkdir(...args);
      barrier?.ready.release();
      if (barrier) await barrier.proceed.promise;
      return result;
    }),
    writeFile: vi.fn(async (filePath: string, data: string, encoding?: string) => {
      writeFileCalls.push({ path: filePath, data: typeof data === 'string' ? data : '' });
      onWrite?.();
      onWrite = undefined;
      return actual.writeFile(filePath, data, encoding as BufferEncoding);
    }),
    rename: vi.fn(async (oldPath: string, newPath: string) => {
      if (renameFailOnce) {
        renameFailOnce = false;
        throw new Error('Simulated crash during rename');
      }
      return actual.rename(oldPath, newPath);
    }),
  };
});

/** The import is dynamic, so the module loads after the mock setup. */
const { SnapshotStore } = await import('../../../../src/projections/views/snapshot-store.js');

describe('SnapshotStore atomic writes', () => {
  let tempDir: string;
  let store: SnapshotStore;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'snapshot-atomic-test-'));
    store = new SnapshotStore(tempDir);
    writeFileCalls.length = 0;
    renameFailOnce = false;
    mkdirBarriers = [];
    onWrite = undefined;
  });

  afterEach(async () => {
    await rmrfAsync(tempDir);
  });

  /**
   * A rename that fails must leave the existing snapshot intact. The mock fails `rename` one time,
   * after `save` writes the temporary file. The last write must go to a `.tmp` path.
   */
  it('snapshotSave_CrashDuringWrite_DoesNotCorruptExistingSnapshot', async () => {
    const originalData = { status: 'good', count: 42 };
    await store.save('test-stream', 'myview', originalData, 5);

    const filePath = path.join(tempDir, 'test-stream.myview.snapshot.json');
    const originalContent = await readFile(filePath, 'utf-8');
    const originalParsed = JSON.parse(originalContent);
    expect(originalParsed.view).toEqual(originalData);

    writeFileCalls.length = 0;

    renameFailOnce = true;

    try {
      await store.save('test-stream', 'myview', { status: 'corrupted' }, 10);
    } catch {
    }

    const afterContent = await readFile(filePath, 'utf-8');
    const afterParsed = JSON.parse(afterContent);
    expect(afterParsed.view).toEqual(originalData);
    expect(afterParsed.highWaterMark).toBe(5);

    expect(writeFileCalls.length).toBeGreaterThan(0);
    const lastWrite = writeFileCalls[writeFileCalls.length - 1];
    expect(lastWrite.path).not.toBe(filePath);
    expect(lastWrite.path).toContain('.tmp');
  });

  /**
   * Two saves in one millisecond once shared a temp path, so the second rename found it gone.
   * Both mkdir barriers finish before either save enters atomicReplace. The first staged write proves entry before the other barrier opens.
   */
  it('snapshotSave_TwoSavesInOneMillisecond_BothResolveAndTheLastIsPublished', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    try {
      for (const reverse of [false, true]) {
        const a = { ready: signal(), proceed: signal() };
        const b = { ready: signal(), proceed: signal() };
        mkdirBarriers = [a, b];
        writeFileCalls.length = 0;
        const entered = signal();
        onWrite = entered.release;
        const saves = [
          store.save('test-stream', 'myview', { writer: 'a' }, 1),
          store.save('test-stream', 'myview', { writer: 'b' }, 2),
        ];
        const settled = Promise.allSettled(saves);
        try {
          await Promise.all([a.ready.promise, b.ready.promise]);
          const first = reverse ? b : a;
          const last = reverse ? a : b;
          first.proceed.release();
          await entered.promise;
          last.proceed.release();
          const results = await settled;
          expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
          const target = path.join(tempDir, 'test-stream.myview.snapshot.json');
          const saved = JSON.parse(await readFile(target, 'utf-8'));
          expect({ view: saved.view, highWaterMark: saved.highWaterMark }).toEqual(
            reverse ? { view: { writer: 'a' }, highWaterMark: 1 } : { view: { writer: 'b' }, highWaterMark: 2 },
          );
          expect(saved.schemaVersion).toBe(EVENT_SCHEMA_VERSION);
          expect(Number.isFinite(Date.parse(saved.savedAt))).toBe(true);
          expect(writeFileCalls).toHaveLength(2);
          expect(new Set(writeFileCalls.map((write) => write.path)).size).toBe(2);
          for (const write of writeFileCalls) {
            expect(write.path).not.toBe(target);
            expect(write.path).toContain('.tmp');
          }
          expect(await readdir(tempDir)).toEqual(['test-stream.myview.snapshot.json']);
        } finally {
          a.proceed.release();
          b.proceed.release();
          await settled;
          mkdirBarriers = [];
          onWrite = undefined;
        }
      }
    } finally {
      now.mockRestore();
    }
  });
});

/** A view name and the versioned snapshot name that a namespace map gives it. */
const SEEDED_VIEW = 'seeded-view';
const SEEDED_SNAPSHOT_NAME = 'seeded-view-v2';

describe('SnapshotStore namespaced lineage', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'snapshot-lineage-test-'));
  });

  afterEach(async () => {
    await rmrfAsync(tempDir);
  });

  /**
   * A snapshot under the plain view name is of an older lineage. A store with the namespace map does
   * not read it. Thus `load` misses, and the materializer folds the stream from `init`.
   */
  it('NamespacedSnapshot_PlainLineageFile_IgnoredAndFullyRefolded', async () => {
    const streamId = 'feat-lineage';

    const v1Store = new SnapshotStore(tempDir);
    await v1Store.save(streamId, SEEDED_VIEW, { featureId: streamId, stale: true }, 7);
    const v1Path = path.join(tempDir, `${streamId}.${SEEDED_VIEW}.snapshot.json`);
    await expect(readFile(v1Path, 'utf-8')).resolves.toContain('stale');

    const v2Store = new SnapshotStore(tempDir, { [SEEDED_VIEW]: SEEDED_SNAPSHOT_NAME });
    const loaded = await v2Store.load(streamId, SEEDED_VIEW);

    expect(loaded).toBeUndefined();
  });

  /** A store with the namespace map writes only the namespaced file, and loads it back. */
  it('NamespacedSnapshot_WritesNamespacedName', async () => {
    const streamId = 'feat-writes-v2';

    const v2Store = new SnapshotStore(tempDir, { [SEEDED_VIEW]: SEEDED_SNAPSHOT_NAME });
    await v2Store.save(streamId, SEEDED_VIEW, { featureId: streamId, repoRoot: '/r' }, 3);

    const files = await readdir(tempDir);
    expect(files).toContain(`${streamId}.${SEEDED_SNAPSHOT_NAME}.snapshot.json`);
    expect(files).not.toContain(`${streamId}.${SEEDED_VIEW}.snapshot.json`);

    const loaded = await v2Store.load(streamId, SEEDED_VIEW);
    expect(loaded?.view).toEqual({ featureId: streamId, repoRoot: '/r' });
  });

  /**
   * `EVENT_SCHEMA_VERSION` controls event migration, not view snapshots. A change to the snapshot
   * name must not change that version. `event-migration.test.ts` holds the primary pin.
   */
  it('EventSchemaVersion_Untouched_Remains1_0', () => {
    expect(EVENT_SCHEMA_VERSION).toBe('1.0');
  });
});
