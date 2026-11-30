// Acceptance test: an agent posture spec resolves to effective capabilities.
// `resolvePosture(spec, runtime)` returns the posture-derived set unioned with the handshake declarations.
// The first suite asserts the union and the posture-derived members. It does not test the override priority.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { resolvePosture, createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import type { Capability } from '../../../../src/runtime/agents/capabilities.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { dispatch, stubCompositeHandler } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

describe('Capability_PostureSpec_ResolverDerivesEffectiveCapabilities (DR-6)', () => {
  it('derives effective capabilities from posture unioned with handshake declarations', () => {
    const spec = {
      id: 'implementer' as const,
      posture: 'task-isolated' as const,
    };
    const runtime = {
      capabilities: ['subagent:spawn'] as readonly Capability[],
    };

    const effective = resolvePosture(spec, runtime);

    expect(effective.has('fs:read')).toBe(true);
    expect(effective.has('fs:write')).toBe(true);
    expect(effective.has('isolation:worktree')).toBe(true);

    expect(effective.has('subagent:spawn')).toBe(true);
  });
});

/**
 * The runtime grants the caller `mcp:exarchos:readonly`. The posture grants filesystem reads.
 * Dispatch must reject its `settle` call at `enforceReadonlyGate`, before the composite handler runs.
 * The test makes a real `dispatch()` call with a spy as the composite handler.
 * The uncalled spy is the proof, because a handler that rejects internally still runs.
 */
describe('Resolver_ReadOnlyCaller_RejectedBeforeMergeHandler (#1305 T14)', () => {
  let tmpDir: string;
  let ctx: DispatchContext;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'resolver-gate-test-'));
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = { stateDir: tmpDir, eventStore, enableTelemetry: false };
  });

  afterEach(async () => {
    ctx.eventStore.close();
    await rmrfAsync(tmpDir);
  });

  /**
   * The first assertions confirm the posture and runtime grant resolve to a read-only capability set.
   * The settle action is registered, so the rejection exercises the capability gate.
   */
  it('rejects a read-only caller at the resolver gate without entering the merge handler', async () => {
    const readOnlyCaps = resolvePosture(
      { posture: 'read-only' },
      { capabilities: ['mcp:exarchos:readonly'] },
    );
    expect(readOnlyCaps.has('fs:read')).toBe(true);
    expect(readOnlyCaps.has('mcp:exarchos:readonly')).toBe(true);
    expect(readOnlyCaps.has('mcp:exarchos')).toBe(false);
    expect(readOnlyCaps.has('fs:write')).toBe(false);
    expect(readOnlyCaps.has('shell:exec')).toBe(false);

    const readonlyCtx: DispatchContext = {
      ...ctx,
      capabilityResolver: createInMemoryResolver(readOnlyCaps),
    };

    const compositeSpy = vi.fn(async () => ({ success: true as const, data: {} }));
    const restore = stubCompositeHandler('exarchos_orchestrate', compositeSpy);

    try {
      const result = await dispatch(
        'exarchos_orchestrate',
        { action: 'settle', featureId: 'readonly-merge', batchId: 'batch-a' },
        readonlyCtx,
      );

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('CAPABILITY_DENIED');
      expect(result.error?.tool).toBe('exarchos_orchestrate');
      expect(result.error?.action).toBe('settle');

      expect(compositeSpy).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });
});
