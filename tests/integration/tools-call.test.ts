// Integration test for the `tools/call` carrier.
//
// The test calls one read-only action of each visible composite tool through the in-memory
// transport pair of the SDK. It asserts the carrier contract:
//
//   1. The response holds `content[0].text` and `structuredContent`, the typed envelope payload.
//      The text block is the copy that MCP 2025-11-25 recommends for clients that read only text.
//   2. `JSON.parse(content[0].text)` deep-equals `structuredContent`, so the carrier does not
//      reshape or truncate either surface.
//   3. `structuredContent` parses with `EnvelopeSchema(z.unknown())` from
//      `src/contract/schemas/envelope.ts`.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { z } from 'zod';
import {
  createV2Client,
  createV2LinkedTransportPair,
  connectV2Client,
  connectV2Server,
  type V2Client,
  type V2InMemoryTransport,
} from '../../src/contract/sdk/seam.js';
import { createMcpServer } from '../../src/adapters/mcp/mcp.js';
import { EventStore } from '../../src/events/store.js';
import { EnvelopeSchema } from '../../src/contract/schemas/envelope.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

interface CallToolEnvelopeResult {
  content?: Array<{ type: string; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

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

describe('F.2 — tools/call carrier round-trip (Wave 0 §7)', () => {
  let tmpDir: string;
  let client: V2Client;
  let serverTransport: V2InMemoryTransport;
  let clientTransport: V2InMemoryTransport;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tools-call-test-'));
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    const ctx: DispatchContext = {
      stateDir: tmpDir,
      eventStore,
      enableTelemetry: false,
    };

    const server = createMcpServer(ctx);
    [clientTransport, serverTransport] = createV2LinkedTransportPair();
    client = createV2Client(
      { name: 'tools-call-test', version: '1.0.0' },
      { capabilities: {} },
    );
    await Promise.all([
      connectV2Server(server, serverTransport),
      connectV2Client(client, clientTransport),
    ]);
  });

  /** The hook ignores a failure of `client.close()`, so it always removes the temp directory. */
  afterEach(async () => {
    try {
      await client.close();
    } catch {
    }
    await rmrfAsync(tmpDir);
  });

  for (const probe of READ_ONLY_PROBES) {
    it(`ToolsCall_${probe.tool}_${probe.action}_BothCarriersPresent`, async () => {
      const args: Record<string, unknown> = {
        action: probe.action,
        ...(probe.args ?? {}),
      };

      const result = (await client.callTool({
        name: probe.tool,
        arguments: args,
      })) as CallToolEnvelopeResult;

      expect(Array.isArray(result.content)).toBe(true);
      expect(result.content!.length).toBeGreaterThan(0);
      const textBlock = result.content![0];
      expect(textBlock.type).toBe('text');
      expect(typeof textBlock.text).toBe('string');
      expect(result.structuredContent).toBeDefined();

      const parsed = JSON.parse(textBlock.text) as Record<string, unknown>;
      expect(parsed).toMatchObject({ success: true });
      expect(parsed).not.toHaveProperty('next_actions');
      expect(parsed).not.toHaveProperty('advertised_actions');
      expect(parsed).not.toHaveProperty('_cacheHints');
      expect(parsed).toEqual(result.structuredContent);

      const envParse = EnvelopeSchema(z.unknown()).safeParse(result.structuredContent);
      expect(
        envParse.success,
        envParse.success
          ? undefined
          : `EnvelopeSchema validation failed for ${probe.tool}.${probe.action}: ${JSON.stringify(envParse.error.issues)}`,
      ).toBe(true);
    });
  }
});
