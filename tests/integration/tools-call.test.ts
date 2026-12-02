import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { z } from 'zod';
import { invokeContractAction } from '../../src/contract/cli/generated-client.js';
import { deriveLocalOperatorIdentity } from '../../src/dispatch/caller-identity.js';
import { toEnvelope } from '../../src/format.js';
import { EventStore } from '../../src/events/store.js';
import { EnvelopeSchema } from '../../src/contract/schemas/envelope.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

interface ReadOnlyProbe {
  /** Verb name. */
  action: string;
  /** Additional arguments. */
  args?: Record<string, unknown>;
}

/**
 * Read-only verbs. Each must succeed on an empty state directory, with no seeded events.
 */
const READ_ONLY_PROBES: readonly ReadOnlyProbe[] = [
  { action: 'inspect', args: { featureId: 'cold-probe' } },
  { action: 'describe', args: { actions: ['doctor'] } },
  { action: 'describe', args: { eventTypes: ['task.completed'] } },
  { action: 'doctor' },
];

describe('local request carrier round trip', () => {
  let tmpDir: string;
  let ctx: DispatchContext;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tools-call-test-'));
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = {
      stateDir: tmpDir,
      eventStore,
      enableTelemetry: false,
      callerIdentity: deriveLocalOperatorIdentity(tmpDir),
    };
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
  });

  for (const probe of READ_ONLY_PROBES) {
    it(`${probe.action} returns the documented envelope`, async () => {
      const result = await invokeContractAction(probe.action, { ...probe.args }, ctx);
      const envelope = toEnvelope(result);
      expect(envelope).toMatchObject({ success: true });
      expect(envelope).not.toHaveProperty('next_actions');
      expect(envelope).not.toHaveProperty('advertised_actions');
      expect(envelope).not.toHaveProperty('_cacheHints');
      expect(EnvelopeSchema(z.unknown()).safeParse(envelope).success).toBe(true);
    });
  }
});
