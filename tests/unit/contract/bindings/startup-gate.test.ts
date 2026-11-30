import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { EventStore } from '../../../../src/events/store.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

const SEEDED = 'SEEDED_BINDING_GATE_FAILURE';
vi.mock('../../../../src/contract/bindings/verify-bindings.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/contract/bindings/verify-bindings.js')>();
  return {
    ...actual,
    assertBindingsAtStartup: () => {
      throw new Error(SEEDED);
    },
  };
});

describe('Local request binding validation', () => {
  let tmpDir: string;
  let ctx: DispatchContext;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'binding-gate-test-'));
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = { stateDir: tmpDir, eventStore, enableTelemetry: false };
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
    vi.restoreAllMocks();
  });

  /** The ctx is valid, so the only reason to throw is the seeded binding gate. */
  it('LinkedRequest_RefusesToStart_WhenBindingGateFails', async () => {
    const { callLinkedAction } = await import('../../../../src/contract/cli/linked-request.js');
    await expect(callLinkedAction('exarchos_view', { action: 'inspect', featureId: 'test' }, ctx)).rejects.toThrow(SEEDED);
  });
});
