import { z } from 'zod';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { envelopeToToolResult, toEnvelope, type ToolResult } from '../../format.js';
import { getFullRegistry } from '../../registry.js';
import { handleActionRequest, toMcpResult } from '../action-request.js';
import { assertBindingsAtStartup } from '../bindings/verify-bindings.js';
import { EnvelopeSchema } from '../schemas/envelope.js';
import {
  connectV2Client,
  connectV2Server,
  createV2Client,
  createV2LinkedTransportPair,
  createV2Server,
} from '../sdk/seam.js';

const wireEnvelopeSchema = EnvelopeSchema(z.unknown());

/** Runs one tools/call exchange over a connection that never leaves the process. */
export async function callLinkedAction(
  name: string,
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  assertBindingsAtStartup();
  const server = createV2Server({ name: 'exarchos-contract', version: '1' }, { capabilities: { tools: {} } });
  const client = createV2Client({ name: 'exarchos-cli', version: '1' });
  const [clientTransport, serverTransport] = createV2LinkedTransportPair();

  server.setRequestHandler('tools/call', async ({ params }) => {
    const tool = getFullRegistry().find((entry) => entry.name === params.name);
    if (tool === undefined) {
      return toMcpResult(toEnvelope({
        success: false,
        error: { code: 'UNKNOWN_TOOL', message: `Unknown action group "${params.name}"` },
      }));
    }
    return toMcpResult(await handleActionRequest(tool.name, tool.actions, params.arguments ?? {}, ctx));
  });
  try {
    await connectV2Server(server, serverTransport);
    await connectV2Client(client, clientTransport);
    const result = await client.callTool({ name, arguments: args });
    const parsed = wireEnvelopeSchema.safeParse(result.structuredContent);
    if (!parsed.success || result.isError !== !parsed.data.success) {
      return { success: false, error: { code: 'OUTPUT_CONTRACT_VIOLATION', message: 'Invalid local wire response' } };
    }
    return envelopeToToolResult(result.structuredContent as Parameters<typeof envelopeToToolResult>[0]);
  } finally {
    try {
      await client.close();
    } finally {
      await server.close();
    }
  }
}
