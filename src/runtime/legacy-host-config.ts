/** Identifies the retired Exarchos and Testgen stdio registrations. */

import { join } from 'node:path';

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

function isRetiredServer(id: string, value: unknown, home: string): boolean {
  const server = object(value);
  if (server === undefined) return false;
  if (id === 'testgen' || id === 'testgen-mcp') {
    return server.command === 'testgen-mcp' && (server.args === undefined ||
      (Array.isArray(server.args) && server.args.length === 0));
  }
  if (!['exarchos', 'exarchos-readonly'].includes(id) || !Array.isArray(server.args)) return false;
  const args: unknown[] = server.args;
  if (server.command === 'exarchos') {
    return args[0] === 'mcp' && (args.length === 1 || (args.length === 2 && args[1] === '--operator'));
  }
  if (server.command === 'node' && typeof args[0] === 'string' && home) {
    return args[0].replaceAll('\\', '/') === join(home, '.claude', 'mcp-servers', 'exarchos-mcp.js').replaceAll('\\', '/');
  }
  return server.command === 'npx' && args.some(
    (arg) => typeof arg === 'string' && /^@anthropic-ai\/claude-code(?:@[^\s]+)?$/.test(arg),
  );
}

/** Copies the config only when a recognized legacy registration is present. */
export function stripLegacyMcp(config: JsonObject, home: string): JsonObject {
  let next = config;
  for (const key of ['mcpServers', 'servers']) {
    const servers = object(config[key]);
    if (!servers) continue;
    const kept = Object.entries(servers).filter(
      ([id, value]) => !isRetiredServer(id, value, home),
    );
    if (kept.length !== Object.keys(servers).length) {
      next = { ...next, [key]: Object.fromEntries(kept) };
    }
  }
  return next;
}

/** Includes project-scoped Claude Code registrations for the current workspace. */
export function stripLegacyClaudeMcp(config: JsonObject, home: string, projectRoot: string): JsonObject {
  const next = stripLegacyMcp(config, home);
  const projects = object(config.projects);
  const project = object(projects?.[projectRoot]);
  if (!project) return next;
  const cleaned = stripLegacyMcp(project, home);
  return cleaned === project ? next : { ...next, projects: { ...projects, [projectRoot]: cleaned } };
}
