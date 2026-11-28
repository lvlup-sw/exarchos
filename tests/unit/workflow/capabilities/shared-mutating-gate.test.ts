// The shared-mutating posture gate must stay absent. This file proves that it is gone, because a later edit can add it again by accident.
// The gate is wrong for three reasons:
//
// - Postures are not an authority order. `task-isolated` holds a strict superset of the `shared-mutating` capabilities.
//   A gate that denies `task-isolated` denies the more capable tier.
// - Such a gate claims that a `task-isolated` agent cannot write outside its worktree. The invariants catalog forbids that claim.
//   The launcher cwd and worktree ownership never prove write confinement.
// - In production, the dispatch resolver holds the capabilities of the local process, not the posture of the calling agent.
//   Thus a posture gate at dispatch cannot judge that agent.
//   Agent postures apply at render time, through `resolveCapabilities` and the `isolation: worktree` frontmatter of the agent.
//
// The harness owns the landing on the shared ref, and the coordinator records it with a `merge.executed` row.
// `enforceReadonlyGate` keeps state authority, so dispatch still rejects the read-only caller below.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import * as resolverModule from '../../../../src/workflow/capabilities/resolver.js';
import { capabilitiesForPosture } from '../../../../src/workflow/capabilities/posture-mapping.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { dispatch, READ_ONLY_ACTIONS, stubCompositeHandler } from '../../../../src/dispatch/core/dispatch.js';
import { deriveLocalOperatorIdentity } from '../../../../src/dispatch/caller-identity.js';
import { EventStore } from '../../../../src/events/store.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

describe('shared-mutating posture gate — removed (INV-11)', () => {
  let tmpDir: string;
  let eventStore: EventStore;
  let ctx: DispatchContext;

  const taskIsolatedCaps = [...capabilitiesForPosture('task-isolated')];
  const readOnlyCaps = [...capabilitiesForPosture('read-only')];

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shared-mutating-gate-'));
    eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = { stateDir: tmpDir, eventStore, enableTelemetry: false };
  });

  afterEach(async () => {
    eventStore.close();
    await rmrfAsync(tmpDir);
  });

  it('SharedMutatingGate_IsNotExported_SoItCannotBeRewired', () => {
    expect(
      (resolverModule as Record<string, unknown>).enforceSharedMutatingGate,
      'enforceSharedMutatingGate was deleted under INV-11 — see the header of ' +
        'this file before re-introducing it.',
    ).toBeUndefined();
  });

  /**
   * If a posture-table edit makes a capability-ordered gate possible, this test fails.
   * The size check stops an empty set from passing the subset check.
   */
  it('PostureCapabilities_TaskIsolated_IsAStrictSupersetOfSharedMutating', () => {
    const taskIsolated = capabilitiesForPosture('task-isolated');
    const sharedMutating = capabilitiesForPosture('shared-mutating');

    expect(sharedMutating.size).toBeGreaterThan(0);
    for (const cap of sharedMutating) {
      expect(taskIsolated.has(cap), `task-isolated is missing ${cap}`).toBe(true);
    }
    expect(taskIsolated.size).toBeGreaterThan(sharedMutating.size);
  });

  /**
   * The absent posture gate must not widen state authority, so the read-only gate still rejects a registered
   * mutating action. The code is the proof, because an unknown or retired action fails before the gate runs.
   */
  it('ReadOnlyCaller_Settle_IsRejected_ByTheReadonlyGate', async () => {
    const resolver = createInMemoryResolver(readOnlyCaps);
    expect(resolver.has('mcp:exarchos:readonly')).toBe(true);
    expect(resolver.has('mcp:exarchos')).toBe(false);
    expect(READ_ONLY_ACTIONS.exarchos_orchestrate).not.toContain('settle');

    const readOnlyCtx: DispatchContext = { ...ctx, capabilityResolver: resolver };
    const streamsBefore = eventStore.listStreams();

    const compositeSpy = vi.fn(async () => ({ success: true as const, data: {} }));
    const restore = stubCompositeHandler('exarchos_orchestrate', compositeSpy);
    try {
      const result = await dispatch(
        'exarchos_orchestrate',
        { action: 'settle', featureId: 'readonly-gate', batchId: 'batch-a' },
        readOnlyCtx,
      );

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('CAPABILITY_DENIED');
      expect(compositeSpy).not.toHaveBeenCalled();
      expect(eventStore.listStreams()).toEqual(streamsBefore);
    } finally {
      restore();
    }
  });
});
