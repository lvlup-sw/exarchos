import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({
  execSync: vi.fn((command: string, options?: { encoding?: string }) => {
    const text = command.includes('symbolic-ref')
      ? 'refs/remotes/origin/main'
      : 'Tests: 1 passed, 0 failed';
    return options?.encoding === 'utf-8' ? text : Buffer.from(text);
  }),
  execFileSync: vi.fn(() => Buffer.from('')),
}));

vi.mock('../../../src/verbs/verification/lifecycle-check.js', () => {
  const run = { argv: ['leg'], end: 'exited' as const, exitCode: 0, stdout: 'Tests: 1 passed, 0 failed', stderr: '' };
  return {
    admitLifecycleLegs: vi.fn(async () => [{ name: 'test', kind: 'command', run }, { name: 'typecheck', kind: 'typecheck', run }]),
  };
});

import { createInMemoryResolver } from '../../../src/workflow/capabilities/resolver.js';
import {
  deriveMcpCallerIdentity,
  snapshotCallerAuthorization,
} from '../../../src/dispatch/caller-identity.js';
import {
  mintDispatchContext,
  runWithDispatchContext,
} from '../../../src/dispatch/dispatch-context.js';
import type { EventStore } from '../../../src/events/store.js';
import type { ToolResult } from '../../../src/format.js';
import { handlePrepareSynthesis } from '../../../src/verbs/team/prepare-synthesis.js';
import { handleReviewVerdict } from '../../../src/verbs/review/review-verdict.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

const PHASE_ATTEMPT_ID = 'phase-attempt:task-009';

function dispatchContext() {
  const identity = deriveMcpCallerIdentity({ sessionId: 'phase-gate-tests' });
  return mintDispatchContext(
    undefined,
    snapshotCallerAuthorization(
      identity,
      createInMemoryResolver([
        'fs:read',
        'fs:write',
        'shell:exec',
        'isolation:worktree',
        'mcp:exarchos',
      ]),
    ),
  );
}

function fakeStore(
  phase: string,
  options: {
    failEvidence?: boolean;
    incompleteTask?: boolean;
    /** Omit the v2.12 attempt stamp, as a workflow that predates it does. */
    legacyNoPhaseAttempt?: boolean;
  } = {},
): EventStore {
  const sourceEvents: Record<string, unknown>[] = [
    {
      type: 'workflow.transition',
      timestamp: '2026-07-21T22:45:00.000Z',
      data: {
        to: phase,
        ...(options.legacyNoPhaseAttempt ? {} : { phaseAttemptId: PHASE_ATTEMPT_ID }),
      },
    },
    ...(options.incompleteTask
      ? [{
          type: 'task.assigned',
          timestamp: '2026-07-21T22:45:01.000Z',
          data: { taskId: 'task-009', title: 'Task 009' },
        }]
      : []),
  ];
  const persisted: Record<string, unknown>[] = [];
  return {
    query: async (_streamId: string, query?: { type?: string }) => {
      const events = [...sourceEvents, ...persisted];
      return (query?.type === undefined
        ? events
        : events.filter((event) => event.type === query.type)) as never;
    },
    append: async (streamId: string, event: Record<string, unknown>) => {
      if (event.type === 'admission.evidence-recorded' && options.failEvidence) {
        throw new Error('durable evidence unavailable');
      }
      const persistedEvent = {
        id: `event-${persisted.length + 1}`,
        streamId,
        sequence: persisted.length + 1,
        timestamp: '2026-07-21T22:45:02.000Z',
        ...event,
      };
      persisted.push(persistedEvent);
      return persistedEvent as never;
    },
  } as unknown as EventStore;
}

function evidenceReference(result: ToolResult): Record<string, unknown> {
  const data = result.data as Record<string, unknown>;
  const references = data.evidenceReferences as Record<string, unknown>[];
  expect(references).toHaveLength(1);
  return references[0]!;
}

describe('migrated phase gate durable evidence', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'phase-gate-evidence-'));
  });

  afterEach(async () => {
    await rmrfAsync(root);
  });

  /**
   * `prepare_synthesis` is the blocking gate, so a refusal here stops the
   * synthesize phase. It needs an explicit `repoRoot`. The fixture passes `root`,
   * because the file mocks `node:child_process`. The lifecycle check of the local executor is a stub, so the legs are green.
   */
  it('PrepareSynthesis_WorkflowPredatingThePhaseAttemptStamp_IsNotWedged', async () => {
    const result = await runWithDispatchContext(dispatchContext(), () =>
      handlePrepareSynthesis(
        { featureId: 'feature-009', repoRoot: root },
        root,
        fakeStore('review', { legacyNoPhaseAttempt: true }),
      ),
    );

    expect(result.success).toBe(true);
    expect(
      (result as { error?: { code?: string } }).error?.code,
    ).not.toBe('EVIDENCE_SCOPE_UNAVAILABLE');
  });

  it('ReviewVerdict_CompatibleCarrier_AddsPhaseAttemptEvidence', async () => {
    const result = await runWithDispatchContext(dispatchContext(), () =>
      handleReviewVerdict(
        { featureId: 'feature-009', high: 0, medium: 1, low: 0 },
        root,
        fakeStore('review'),
      ),
    );

    expect(result).toMatchObject({
      success: true,
      data: { verdict: 'APPROVED', high: 0, medium: 1, low: 0 },
    });
    expect(evidenceReference(result).subject).toMatchObject({
      kind: 'phase-attempt',
      phaseAttemptId: PHASE_ATTEMPT_ID,
    });
  });

  it('PrepareSynthesis_CompatibleBlockedCarrier_AddsPhaseAttemptEvidence', async () => {
    const result = await runWithDispatchContext(dispatchContext(), () =>
      handlePrepareSynthesis(
        { featureId: 'feature-009' },
        root,
        fakeStore('synthesize', { incompleteTask: true }),
      ),
    );

    expect(result).toMatchObject({
      success: true,
      data: { ready: false, readiness: { tasksComplete: false } },
    });
    expect(evidenceReference(result).subject).toMatchObject({
      kind: 'phase-attempt',
      phaseAttemptId: PHASE_ATTEMPT_ID,
    });
  });

  it('PhaseGate_EvidenceAppendFailure_BlocksSuccess', async () => {
    const invocations = [
      () => handleReviewVerdict(
        { featureId: 'feature-009', high: 0, medium: 0, low: 0 },
        root,
        fakeStore('review', { failEvidence: true }),
      ),
      () => handlePrepareSynthesis(
        { featureId: 'feature-009' },
        root,
        fakeStore('synthesize', {
          failEvidence: true,
          incompleteTask: true,
        }),
      ),
    ];

    for (const invoke of invocations) {
      const result = await runWithDispatchContext(dispatchContext(), invoke);
      expect(result).toEqual({
        success: false,
        error: {
          code: 'EVIDENCE_APPEND_FAILED',
          message: 'durable evidence unavailable',
          action: 'runGate',
        },
      });
    }
  });
});
