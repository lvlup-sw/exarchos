/**
 * The owned MCP SDK seam: the one module that imports the SDK. The tree uses only the v2
 * packages `@modelcontextprotocol/{core,server,client}`. The `SDK_SEAM_BOUNDARY` rule in
 * `architecture/layer-boundaries-seam.ts` rejects a direct SDK import from any other module.
 *
 * The generation brand of `./brand.ts` stays, so the next generation gets the same compile-time
 * rejection. Each constructor factory forwards `ConstructorParameters`, because a restated SDK
 * signature drifts on the next SDK update. No factory uses an `as` assertion to brand its handle.
 *
 * v2 serves no `tasks/*` method. Each one answers `-32601`, and that wire loss is accepted.
 * The owned store contract is in `projections/task-store/port.ts`, and this module does not
 * re-export it, because it belongs to no SDK generation.
 */
import {
  Server as SdkV2Server,
  InMemoryTransport as SdkV2InMemoryTransport,
  LATEST_PROTOCOL_VERSION as SDK_V2_LATEST_PROTOCOL_VERSION,
} from '@modelcontextprotocol/server';
import { ToolSchema } from '@modelcontextprotocol/core';
import type {
  Transport as SdkV2Transport,
  Task as SdkV2Task,
  Request as SdkV2Request,
  RequestId as SdkV2RequestId,
  Result as SdkV2Result,
} from '@modelcontextprotocol/server';
import { StdioServerTransport as SdkV2StdioServerTransport } from '@modelcontextprotocol/server/stdio';

import { Client as SdkV2Client } from '@modelcontextprotocol/client';
import { StdioClientTransport as SdkV2StdioClientTransport } from '@modelcontextprotocol/client/stdio';

import type { V2 } from './brand.js';

export type { SdkGeneration, V1, V2 } from './brand.js';

/** A v2 low-level `Server` instance. */
export type V2Server = V2<SdkV2Server>;
/** A v2 `Client` instance. */
export type V2Client = V2<SdkV2Client>;
/** Any v2 transport. */
export type V2Transport = V2<SdkV2Transport>;
/** A v2 stdio *server* transport. */
export type V2StdioServerTransport = V2<SdkV2StdioServerTransport>;
/** A v2 stdio *client* transport. */
export type V2StdioClientTransport = V2<SdkV2StdioClientTransport>;
/** A v2 in-memory transport (one half of a linked pair). */
export type V2InMemoryTransport = V2<SdkV2InMemoryTransport>;

/** A v2 task payload. */
export type V2Task = V2<SdkV2Task>;
export type V2Request = V2<SdkV2Request>;
export type V2RequestId = SdkV2RequestId;
export type V2Result = V2<SdkV2Result>;

export function parseV2ToolDefinition(tool: unknown) {
  return ToolSchema.parse(tool);
}

export function createV2Server(
  ...args: ConstructorParameters<typeof SdkV2Server>
): V2Server {
  return new SdkV2Server(...args);
}

export function createV2Client(
  ...args: ConstructorParameters<typeof SdkV2Client>
): V2Client {
  return new SdkV2Client(...args);
}

export function createV2StdioServerTransport(
  ...args: ConstructorParameters<typeof SdkV2StdioServerTransport>
): V2StdioServerTransport {
  return new SdkV2StdioServerTransport(...args);
}

export function createV2StdioClientTransport(
  ...args: ConstructorParameters<typeof SdkV2StdioClientTransport>
): V2StdioClientTransport {
  return new SdkV2StdioClientTransport(...args);
}

/**
 * A v2 in-memory linked pair. The function returns both halves from one call, so the seam
 * cannot build a pair with halves from two generations.
 */
export function createV2LinkedTransportPair(): readonly [
  V2InMemoryTransport,
  V2InMemoryTransport,
] {
  return SdkV2InMemoryTransport.createLinkedPair();
}

/**
 * Connects a v2 server to a v2 transport. The `connect` parameter of the SDK has no brand, so a
 * direct call accepts a transport of the other generation. This function makes that a compile error.
 */
export async function connectV2Server(
  server: V2Server,
  transport: V2Transport,
): Promise<void> {
  await server.connect(transport);
}

/** Connects a v2 client to a v2 transport, with the same compile-time check as {@link connectV2Server}. */
export async function connectV2Client(
  client: V2Client,
  transport: V2Transport,
  ...rest: DropFirst<Parameters<SdkV2Client['connect']>>
): Promise<void> {
  await client.connect(transport, ...rest);
}

/** All elements of `T` except the first. It forwards optional tails. */
type DropFirst<T extends readonly unknown[]> = T extends readonly [unknown, ...infer Rest]
  ? Rest
  : [];

/** The protocol version the v2 SDK advertises. */
export const V2_LATEST_PROTOCOL_VERSION: string = SDK_V2_LATEST_PROTOCOL_VERSION;
