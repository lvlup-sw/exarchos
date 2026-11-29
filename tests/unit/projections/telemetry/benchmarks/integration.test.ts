import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { EventStore } from '../../../../../src/events/store.js';
import { TELEMETRY_STREAM } from '../../../../../src/projections/telemetry/constants.js';
import { rmrfAsync } from '../../../../../tools/test-helpers/temp-dir.js';

describe('Telemetry Integration', () => {
  let stateDir: string;

  beforeEach(async () => {
    stateDir = await fs.mkdtemp(path.join(os.tmpdir(), 'telemetry-integration-'));
  });

  afterEach(async () => {
    await rmrfAsync(stateDir);
  });

  it('should emit tool.invoked and tool.completed events when instrumented handler runs', async () => {
    const store = new EventStore(stateDir);
    const { withTelemetry } = await import('../../../../../src/projections/telemetry/middleware.js');

    const mockHandler = async () => ({
      content: [{ type: 'text' as const, text: JSON.stringify({ success: true, data: { test: true } }) }],
      isError: false,
    });
    const instrumented = withTelemetry(mockHandler, 'test_handler', store);

    await instrumented({});

    const events = await store.query(TELEMETRY_STREAM);
    const types = events.map(e => e.type);
    expect(types).toContain('tool.invoked');
    expect(types).toContain('tool.completed');

    const completed = events.find(e => e.type === 'tool.completed');
    expect(completed?.data).toMatchObject({
      tool: 'test_handler',
      durationMs: expect.any(Number),
      responseBytes: expect.any(Number),
      tokenEstimate: expect.any(Number),
    });
  });
});
