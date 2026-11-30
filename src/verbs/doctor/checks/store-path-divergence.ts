import { posix as pathPosix } from 'node:path';
import type { CheckResult } from '../schema.js';
import type { DoctorProbes } from '../probes.js';
import { computeStorePathDivergence } from '../../../utils/paths.js';

export async function storePathDivergence(
  probes: DoctorProbes,
  _signal: AbortSignal,
): Promise<CheckResult> {
  const start = Date.now();
  const base = { category: 'storage' as const, name: 'store-path-divergence' };

  const { cliPath, pluginPath, diverges } = computeStorePathDivergence({
    env: probes.env,
  });

  const legacyDir = pathPosix.dirname(pluginPath);
  const legacyStore = diverges && (await exists(probes, pluginPath) || await exists(probes, pathPosix.join(legacyDir, 'events.db')));
  if (!legacyStore) {
    return {
      ...base,
      status: 'Pass',
      message: `The CLI resolves the event store at ${cliPath}`,
      durationMs: Date.now() - start,
    };
  }

  return {
    ...base,
    status: 'Warning',
    message: `The CLI resolves ${cliPath}. A legacy store also exists at ${legacyDir}.`,
    fix: 'Use doctor --migrate-store for a legacy-only store, or set WORKFLOW_STATE_DIR to select a store.',
    durationMs: Date.now() - start,
  };
}

async function exists(probes: DoctorProbes, file: string): Promise<boolean> {
  try {
    return !(await probes.fs.stat(file)).isDirectory();
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}
