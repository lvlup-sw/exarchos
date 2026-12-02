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

  const previousDir = pathPosix.dirname(pluginPath);
  const previousStore = diverges && (await exists(probes, pluginPath) || await exists(probes, pathPosix.join(previousDir, 'events.db')));
  if (!previousStore) {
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
    message: `The CLI resolves ${cliPath}. A previous store also exists at ${previousDir}.`,
    fix: 'This state directory is from an older Remit. Remove it and start again.',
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
