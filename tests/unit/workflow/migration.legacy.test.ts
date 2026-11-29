import { describe, it, expect } from 'vitest';
import { migrateState, CURRENT_VERSION } from '../../../src/workflow/migration.js';
import { resolveWorkflowState } from '../../../src/verbs/resolve-state.js';
import { makeTempDir, rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { join } from 'node:path';
import { readFile, readdir, writeFile } from 'node:fs/promises';

/** A minimal version 1.0 state, without `_history` and `_checkpoint`. */
function makeV1_0State() {
  return {
    version: '1.0',
    featureId: 'test-feature',
    workflowType: 'feature',
    createdAt: '2025-01-15T10:00:00Z',
    updatedAt: '2025-01-15T10:30:00Z',
    phase: 'ideate',
    artifacts: { design: null, plan: null, pr: null },
    tasks: [],
    worktrees: {},
    reviews: {},
    synthesis: {
      integrationBranch: null,
      mergeOrder: [],
      mergedBranches: [],
      prUrl: null,
      prFeedback: [],
    },
  };
}

/** A minimal version 1.1 state, with `_history` and `_checkpoint`. */
function makeV1_1State() {
  return {
    ...makeV1_0State(),
    version: '1.1',
    _history: {},
    _checkpoint: {
      timestamp: '2025-01-15T10:30:00Z',
      phase: 'ideate',
      summary: '',
      operationsSince: 0,
      fixCycleCount: 0,
      lastActivityTimestamp: '2025-01-15T10:30:00Z',
      staleAfterMinutes: 120,
    },
  };
}

describe('Migration', () => {
  describe('MigrateState_V1_0ToV1_1_AddsInternalFields', () => {
    it('should add _history and _checkpoint when migrating from v1.0', () => {
      const v1_0 = makeV1_0State();
      const result = migrateState(v1_0) as Record<string, unknown>;

      expect(result.version).toBe('1.1');
      expect(result._history).toEqual({});
      expect(result._events).toBeUndefined();
      expect(result._eventSequence).toBeUndefined();
      expect(result._checkpoint).toBeDefined();

      const checkpoint = result._checkpoint as Record<string, unknown>;
      expect(checkpoint.timestamp).toBe('2025-01-15T10:30:00Z');
      expect(checkpoint.phase).toBe('ideate');
      expect(checkpoint.operationsSince).toBe(0);
      expect(checkpoint.fixCycleCount).toBe(0);
      expect(checkpoint.staleAfterMinutes).toBe(120);
    });
  });

  describe('MigrateState_V1_0ToV1_1_NormalizesLegacyAssignee', () => {
    it('should normalize "jules" assignee to "subagent" during migration', () => {
      const v1_0 = makeV1_0State();
      v1_0.tasks = [
        { id: '001', title: 'Task A', status: 'complete', assignee: 'jules' },
        { id: '002', title: 'Task B', status: 'pending', assignee: 'subagent' },
        { id: '003', title: 'Task C', status: 'pending', assignee: 'manual' },
      ] as never;

      const result = migrateState(v1_0) as Record<string, unknown>;
      const tasks = result.tasks as Array<Record<string, unknown>>;

      expect(tasks[0].assignee).toBe('subagent');
      expect(tasks[1].assignee).toBe('subagent');
      expect(tasks[2].assignee).toBe('manual');
    });
  });

  describe('MigrateState_AlreadyCurrent_PassesThrough', () => {
    it('should return v1.1 state unchanged', () => {
      const v1_1 = makeV1_1State();
      const result = migrateState(v1_1);

      expect(result).toEqual(v1_1);
    });
  });

  describe('MigrateState_UnknownVersion_ReturnsMigrationFailed', () => {
    it('should throw MIGRATION_FAILED error for unknown version v2.0', () => {
      const futureState = { ...makeV1_1State(), version: '2.0' };

      expect(() => migrateState(futureState)).toThrow('MIGRATION_FAILED');
    });

    it('should treat missing version field as v1.0 and migrate', () => {
      const noVersion = {
        featureId: 'test-feature',
        workflowType: 'feature',
        createdAt: '2025-01-15T10:00:00Z',
        updatedAt: '2025-01-15T10:30:00Z',
        phase: 'ideate',
        artifacts: { design: null, plan: null, pr: null },
        tasks: [],
        worktrees: {},
        reviews: {},
        synthesis: {
          integrationBranch: null,
          mergeOrder: [],
          mergedBranches: [],
          prUrl: null,
          prFeedback: [],
        },
      };

      const result = migrateState(noVersion) as Record<string, unknown>;
      expect(result.version).toBe(CURRENT_VERSION);
      expect(result._history).toBeDefined();
      expect(result._checkpoint).toBeDefined();
    });
  });

  describe('MigrateState_MigrationChain_V1_0ToV1_1ToV1_2', () => {
    /** Only the 1.0 to 1.1 migration exists, so the chain ends at `CURRENT_VERSION` after one step. */
    it('should chain migrations from v1.0 through v1.1 to v1.2 (if registered)', () => {
      const v1_0 = makeV1_0State();
      const result = migrateState(v1_0) as Record<string, unknown>;

      expect(result.version).toBe(CURRENT_VERSION);
      expect(result._history).toBeDefined();
      expect(result._checkpoint).toBeDefined();
    });
  });

  describe('CURRENT_VERSION export', () => {
    it('should export CURRENT_VERSION as 1.1', () => {
      expect(CURRENT_VERSION).toBe('1.1');
    });
  });
});

/** The old file upcasts for an explicit read. The disk bytes stay the same. */
it('LegacyResolve_UpcastsV10InMemoryAndLeavesTheFileUntouched', async () => {
  const directory = makeTempDir('legacy-state-read-');
  const stateFile = join(directory, 'test-feature.state.json');
  const bytes = JSON.stringify(makeV1_0State());
  try {
    await writeFile(stateFile, bytes);
    const first = await resolveWorkflowState({ stateFile });
    expect(first).toMatchObject({ state: { version: CURRENT_VERSION, phase: 'plan' } });
    expect(await resolveWorkflowState({ stateFile })).toEqual(first);
    expect(await readFile(stateFile, 'utf-8')).toBe(bytes);
    expect(await readdir(directory)).toEqual(['test-feature.state.json']);
  } finally {
    await rmrfAsync(directory);
  }
});
