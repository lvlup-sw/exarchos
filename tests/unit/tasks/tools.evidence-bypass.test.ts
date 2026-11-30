// Caller evidence is kept as provenance only. Completion requires a passing runner verdict.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { EventStore } from '../../../src/events/store.js';
import { handleTaskComplete, resetModuleEventStore } from '../../../src/verbs/tasks/tools.js';
import { resetMaterializerCache } from '../../../src/projections/views/tools.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { seedStaticAnalysisVerdict } from '../../helpers/static-analysis-verdict.js';
import { runAsTrustedCaller } from '../../../tools/test-helpers/trusted-context.js';
import {
  deriveMcpCallerIdentity,
  snapshotCallerAuthorization,
} from '../../../src/dispatch/caller-identity.js';
import {
  mintDispatchContext,
  runWithDispatchContext,
} from '../../../src/dispatch/dispatch-context.js';
import { createInMemoryResolver } from '../../../src/workflow/capabilities/resolver.js';

let tempDir: string;

beforeEach(async () => {
  resetModuleEventStore();
  resetMaterializerCache();
  tempDir = await mkdtemp(path.join(tmpdir(), 'evidence-bypass-'));
});

afterEach(async () => {
  resetModuleEventStore();
  resetMaterializerCache();
  await rmrfAsync(tempDir);
});

/** A stream that holds one assigned task and no `gate.executed` event. */
async function seededStore(streamId: string, taskId: string): Promise<EventStore> {
  const store = new EventStore(tempDir);
  await store.append(streamId, {
    type: 'task.assigned',
    data: { taskId, title: 'Evidence bypass subject', assignee: 'agent-1' },
  });
  return store;
}

/**
 * Runs `fn` as a delegated agent, which is the posture of a governed implementer. Like
 * `runAsTrustedCaller`, it composes the production dispatch primitives, so it cannot drift from
 * real dispatch. `deriveMcpCallerIdentity` gives the transport-derived `role: 'agent'`. That role
 * is the difference from the operator path that the handler reads.
 */
function runAsDelegatedAgent<T>(sessionId: string, fn: () => T | Promise<T>): Promise<T> {
  const authorization = snapshotCallerAuthorization(
    deriveMcpCallerIdentity({ sessionId }),
    createInMemoryResolver([
      'fs:read',
      'fs:write',
      'shell:exec',
      'isolation:worktree',
      'mcp:exarchos',
    ]),
  );
  return Promise.resolve(
    runWithDispatchContext(mintDispatchContext(undefined, authorization), fn),
  );
}

describe('DR-2: caller-supplied evidence cannot satisfy a blocking gate', () => {
  /**
   * The stream holds no `gate.executed` event, and the evidence claims a passing test run. The
   * handler refuses the call and records no `task.completed` event.
   */
  it('TaskComplete_CallerSuppliedEvidence_CannotSatisfyBlockingGate', async () => {
    const store = await seededStore('dr2-blocking', 'T-01');

    const result = await handleTaskComplete(
      {
        taskId: 'T-01',
        streamId: 'dr2-blocking',
        evidence: { type: 'test', output: '5727 tests passed', passed: true },
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
    expect(result.error?.unmetGates).toContain('static-analysis');

    expect(await store.query('dr2-blocking', { type: 'task.completed' })).toHaveLength(0);
  });

  /**
   * The blocking rule does not depend on a capability. The trusted local operator also cannot
   * satisfy a blocking gate with evidence. Only a gate run can.
   */
  it('TaskComplete_CallerSuppliedEvidence_CannotSatisfyBlockingGateEvenAsOperator', async () => {
    const store = await seededStore('dr2-blocking-op', 'T-01');

    const result = await runAsTrustedCaller(tempDir, () =>
      handleTaskComplete(
        {
          taskId: 'T-01',
          streamId: 'dr2-blocking-op',
          evidence: { type: 'manual', output: 'docs-only task — no gates run', passed: true },
        },
        tempDir,
        store,
      ),
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
    expect(result.error?.unmetGates).toContain('static-analysis');
  });

  it('TaskComplete_DelegatedAgentCannotReplaceRunnerEvidence', async () => {
    const store = await seededStore('dr2-delegated', 'T-01');

    const result = await runAsDelegatedAgent('agent-session-1', () =>
      handleTaskComplete(
        {
          taskId: 'T-01',
          streamId: 'dr2-delegated',
          evidence: { type: 'test', output: 'green across the board', passed: true },
        },
        tempDir,
        store,
      ),
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');

    expect(await store.query('dr2-delegated', { type: 'task.completed' })).toHaveLength(0);
  });
});

describe('DR-2: evidence as PROVENANCE RECORD is preserved', () => {
  /**
   * When a passing runner verdict satisfies the gate, the handler copies the caller evidence to
   * `task.completed` unchanged and sets `verified` to `true`.
   */
  it('TaskComplete_EvidenceWithPassingGate_StillRecordedAsProvenance', async () => {
    const store = await seededStore('dr2-record', 'T-01');
    await seedStaticAnalysisVerdict(store, { streamId: 'dr2-record', taskId: 'T-01', stateDir: tempDir });

    const evidence = { type: 'test' as const, output: '5727 tests passed', passed: true };
    const result = await handleTaskComplete(
      { taskId: 'T-01', streamId: 'dr2-record', evidence },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);

    const [completed] = await store.query('dr2-record', { type: 'task.completed' });
    const data = completed.data as Record<string, unknown>;
    expect(data.evidence).toEqual(evidence);
    expect(data.verified).toBe(true);
  });

  /** With no evidence, the event holds an explicit `verified: false`, not an absent field. */
  it('TaskComplete_NoEvidenceWithPassingGate_RecordsVerifiedFalse', async () => {
    const store = await seededStore('dr2-unverified', 'T-01');
    await seedStaticAnalysisVerdict(store, { streamId: 'dr2-unverified', taskId: 'T-01', stateDir: tempDir });

    const result = await handleTaskComplete(
      { taskId: 'T-01', streamId: 'dr2-unverified' },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);

    const [completed] = await store.query('dr2-unverified', { type: 'task.completed' });
    const data = completed.data as Record<string, unknown>;
    expect(data.evidence).toBeUndefined();
    expect(data.verified).toBe(false);
  });
});
