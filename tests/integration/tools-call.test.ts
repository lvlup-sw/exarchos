import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { z } from 'zod';
import { callLinkedAction } from '../../src/contract/cli/linked-request.js';
import { toEnvelope } from '../../src/format.js';
import { EventStore } from '../../src/events/store.js';
import { EnvelopeSchema } from '../../src/contract/schemas/envelope.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

interface ReadOnlyProbe {
  /** Visible composite tool name. */
  tool: string;
  /** Action discriminator chosen for the probe (read-only, no setup). */
  action: string;
  /** Additional arguments beyond `action`. */
  args?: Record<string, unknown>;
}

/**
 * One read-only action for each visible composite tool. Each must succeed on an empty state
 * directory, with no `init` and no seeded events.
 */
const READ_ONLY_PROBES: readonly ReadOnlyProbe[] = [
  { tool: 'exarchos_view', action: 'inspect', args: { featureId: 'cold-probe' } },
  { tool: 'exarchos_workflow', action: 'describe', args: { actions: ['feedback'] } },
  { tool: 'exarchos_event', action: 'describe', args: { eventTypes: ['task.completed'] } },
  { tool: 'exarchos_orchestrate', action: 'describe', args: { actions: ['doctor'] } },
];

describe('local request carrier round trip', () => {
  let tmpDir: string;
  let ctx: DispatchContext;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tools-call-test-'));
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = { stateDir: tmpDir, eventStore, enableTelemetry: false };
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
  });

  for (const probe of READ_ONLY_PROBES) {
    it(`${probe.tool}.${probe.action} returns the documented envelope`, async () => {
      const result = await callLinkedAction(probe.tool, { action: probe.action, ...probe.args }, ctx);
      const envelope = toEnvelope(result);
      expect(envelope).toMatchObject({ success: true });
      expect(envelope).not.toHaveProperty('next_actions');
      expect(envelope).not.toHaveProperty('advertised_actions');
      expect(envelope).not.toHaveProperty('_cacheHints');
      expect(EnvelopeSchema(z.unknown()).safeParse(envelope).success).toBe(true);
    });
  }
});
