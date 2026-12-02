// @oracle-sources: ../../../../src/verbs/composite.ts, seeded workflow streams and expected error envelopes in this test
/**
 * Envelope conformance for the `remit_view` tool. For each tested action,
 * `handleOrchestrate` must return the envelope: `success`, `data`,
 * `_meta` and `_perf`. Mocks replace the handlers of those actions, so the suite
 * asserts only the wrap at the tool boundary.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';

vi.mock('../../../../src/projections/views/lifecycle/inspect.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../src/projections/views/lifecycle/inspect.js')>()),
  handleViewInspect: vi.fn().mockResolvedValue({ success: true, data: { featureId: 'wf-1', workflowExists: false } }),
}));

vi.mock('../../../../src/projections/views/lifecycle/export.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../src/projections/views/lifecycle/export.js')>()),
  handleViewExport: vi.fn().mockResolvedValue({ success: true, data: { featureId: 'wf-1', workflowExists: false } }),
}));

vi.mock('../../../../src/describe/handler.js', () => ({
  handleUnifiedDescribe: vi.fn().mockResolvedValue({ success: true, data: { actions: [] } }),
}));

import { handleOrchestrate } from '../../../../src/verbs/composite.js';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

/** Asserts the shared envelope shape. */
function assertEnvelopeShape(result: unknown): void {
  expect(result).toBeTypeOf('object');
  expect(result).not.toBeNull();
  const env = result as Record<string, unknown>;

  expect(typeof env.success).toBe('boolean');

  expect(Object.keys(env).sort()).toStrictEqual(['_meta', '_perf', 'data', 'success']);


  expect(env._meta).toBeTypeOf('object');
  expect(env._meta).not.toBeNull();

  expect(env._perf).toBeTypeOf('object');
  expect(env._perf).not.toBeNull();
  const perf = env._perf as Record<string, unknown>;
  expect(typeof perf.ms).toBe('number');
}

describe('ViewToolResponses_AllActions_ReturnEnvelope (T039, DR-7)', () => {
  const stateDir = '/tmp/test-view-envelope-state';
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = makeCtx(stateDir);
  });

  it('inspect action returns Envelope', async () => {
    const result = await handleOrchestrate({ action: 'inspect', featureId: 'wf-1' }, ctx);
    assertEnvelopeShape(result);
  });

  it('export action returns Envelope', async () => {
    const result = await handleOrchestrate({ action: 'export', featureId: 'wf-1' }, ctx);
    assertEnvelopeShape(result);
  });

  it('describe action returns Envelope', async () => {
    const result = await handleOrchestrate({ action: 'describe', actions: [] }, ctx);
    assertEnvelopeShape(result);
  });
});
