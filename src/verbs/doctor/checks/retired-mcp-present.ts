/** Detects registrations of the retired Remit stdio command. */

import { join } from 'node:path';
import type { CheckFn } from './__shared__/make-stub-probes.js';
import { RETIRED_MCP_CHECK_NAME } from '../../onboard/legacy-wiring.js';
import { stripLegacyClaudeMcp, stripLegacyMcp } from '../../../runtime/legacy-host-config.js';

export const retiredMcpPresent: CheckFn = async (probes) => {
  const start = Date.now();
  const base = { category: 'agent' as const, name: RETIRED_MCP_CHECK_NAME };
  const home = probes.env.HOME ?? probes.env.USERPROFILE ?? '';
  const projectRoot = probes.repoRoot ?? process.cwd();
  const projectPaths = ['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json'];
  const userConfig = home ? join(home, '.claude.json') : undefined;
  const paths = [...(userConfig ? [userConfig] : []), ...projectPaths.map((path) => join(projectRoot, path))];
  for (const path of paths) {
    try {
      const config: unknown = JSON.parse(await probes.fs.readFile(path));
      if (typeof config !== 'object' || config === null || Array.isArray(config)) continue;
      const settings = config as Record<string, unknown>;
      const next = path === userConfig
        ? stripLegacyClaudeMcp(settings, home, projectRoot)
        : stripLegacyMcp(settings, home);
      if (next === settings) continue;
      return {
        ...base,
        status: 'Warning',
        message: `Retired Remit MCP registration is still installed in ${path}`,
        fix: 'Run remit onboard or remit doctor --fix to remove the retired registration',
        durationMs: Date.now() - start,
      };
    } catch {
    }
  }

  return {
    ...base,
    status: 'Pass',
    message: 'No retired Remit MCP registrations installed',
    durationMs: Date.now() - start,
  };
};
