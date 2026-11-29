/**
 * The parity contract. It declares, for each action, the envelope fields that must be
 * equal between the CLI transport and the MCP `tools/call` transport.
 */

/** How to compare the CLI result and the MCP result of one action. */
export type ParitySpec = {
  /** A logical key for the action, such as `view.inspect`. One key covers both transports. */
  action: string;
  /** Dot-paths whose values must be equal across transports after `normalize`. */
  fieldsRequiringEquality: string[];
  /**
   * Dot-paths that can differ, such as `_transport.requestId`. `assertParity` does not
   * read the list. It records each exception for a reader.
   */
  fieldsAllowedToDiffer: string[];
};

/**
 * The contract entries. Add an action when a parity test needs it.
 * `action` is a logical key, not always the action on the wire. The parity test for `view.inspect`
 * calls `exarchos_view.inspect` through MCP and `exarchos describe` through the CLI.
 */
export const PARITY_CONTRACT: ParitySpec[] = [
  {
    action: 'view.inspect',
    /**
     * The envelope holds the projection of one workflow under `data`, and `resolveDotPath` takes
     * literal paths. Thus each path starts with `data.`.
     */
    fieldsRequiringEquality: ['success', 'data.featureId', 'data.workflowExists', 'data.state.phase', 'data.taskProgress', 'data.eventCount'],
    /** `_perf` values change between runs, and `_meta` can hold advisory keys of one transport. */
    fieldsAllowedToDiffer: ['_transport.requestId', '_meta', '_perf'],
  },
  {
    action: 'orchestrate.prepare',
    /**
     * `data` is the prepare receipt with the whole capsule. A retry returns the recorded receipt,
     * so the receipt of the second transport must be equal to the receipt of the first.
     */
    fieldsRequiringEquality: ['success', 'data', 'next_actions', '_eventHints', '_meta'],
    fieldsAllowedToDiffer: ['_transport.requestId', '_perf'],
  },
  {
    action: 'orchestrate.settle',
    /**
     * `data` is the settlement receipt. A duplicate settle of the same batch returns the recorded
     * decision, so the receipt must be equal on both transports.
     */
    fieldsRequiringEquality: ['success', 'data', 'next_actions', '_eventHints', '_meta'],
    fieldsAllowedToDiffer: ['_transport.requestId', '_perf'],
  },
  {
    action: 'orchestrate.refusal',
    /** A refused `prepare` or `settle` returns `error` with its code and message, and no `data`. */
    fieldsRequiringEquality: ['success', 'error', '_meta'],
    fieldsAllowedToDiffer: ['_transport.requestId', '_perf'],
  },
];

/**
 * Resolves a dot-path such as `data.featureId` against a value. The `found` flag
 * separates a missing path from a path whose value is `undefined`.
 */
function resolveDotPath(
  source: unknown,
  dotPath: string,
): { found: true; value: unknown } | { found: false } {
  const parts = dotPath.split('.');
  let cursor: unknown = source;
  for (const part of parts) {
    if (cursor === null || typeof cursor !== 'object') {
      return { found: false };
    }
    if (!Object.prototype.hasOwnProperty.call(cursor, part)) {
      return { found: false };
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return { found: true, value: cursor };
}

/**
 * Throws if the two envelopes differ on a required path of `spec`. The usual pair is one
 * CLI envelope and one MCP envelope, but a caller can also pass two MCP envelopes.
 * Each required path must exist on both sides. The comparison is on the JSON text of the
 * two values, so key order counts and the caller must normalize both envelopes first.
 * The error names the first path that is missing or different.
 */
export function assertParity(
  cliResult: unknown,
  mcpResult: unknown,
  spec: ParitySpec,
): void {
  for (const dotPath of spec.fieldsRequiringEquality) {
    const cli = resolveDotPath(cliResult, dotPath);
    const mcp = resolveDotPath(mcpResult, dotPath);

    if (!cli.found || !mcp.found) {
      const missing: string[] = [];
      if (!cli.found) missing.push('cli');
      if (!mcp.found) missing.push('mcp');
      throw new Error(
        `parity violation [${spec.action}]: required field "${dotPath}" missing from ` +
          `${missing.join(' and ')}`,
      );
    }

    const cliJson = JSON.stringify(cli.value);
    const mcpJson = JSON.stringify(mcp.value);
    if (cliJson !== mcpJson) {
      throw new Error(
        `parity violation [${spec.action}]: required field "${dotPath}" differs — ` +
          `cli=${cliJson} mcp=${mcpJson}`,
      );
    }
  }
}
