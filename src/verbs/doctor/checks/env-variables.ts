/**
 * Doctor check that warns on unknown `REMIT_*` names in the environment snapshot.
 */

import type { CheckResult } from '../schema.js';
import type { DoctorProbes } from '../probes.js';
import { PLUGIN_MODE_ENV_KEYS, STORE_LOCATION_ENV_KEYS } from '../../../utils/paths.js';

/**
 * The `REMIT_*` names that the source reads from the environment.
 * A missing name makes `doctor` tell the operator to remove a supported variable.
 * The store keys and the plugin-mode keys come from the lists of the path resolvers, so the two cannot drift.
 * Keep the literal names sorted, so that a duplicate is easy to see.
 */
const KNOWN: ReadonlySet<string> = new Set([
  ...[...Object.values(STORE_LOCATION_ENV_KEYS), ...PLUGIN_MODE_ENV_KEYS].filter((key) => key.startsWith('REMIT_')),
  'REMIT_ALLOW_STORE_DIVERGENCE',
  'REMIT_BUILD_RELEASE_TAG',
  'REMIT_BUILD_VERSION',
  'REMIT_CLI',
  'REMIT_CLI_ENVELOPE',
  'REMIT_DISABLE_CACHE_HINTS',
  'REMIT_EMBEDDED_BINDING',
  'REMIT_FAMILY',
  'REMIT_LINT_STRICT',
  'REMIT_LOG_LEVEL',
  'REMIT_MAX_CACHE_ENTRIES',
  'REMIT_MAX_IDEMPOTENCY_KEYS',
  'REMIT_OUTPUT_ROOT',
  'REMIT_OUTPUT_VALIDATE',
  'REMIT_PLUGIN_TARGETS',
  'REMIT_PREFLIGHT_DEBUG',
  'REMIT_PROJECT_ROOT',
  'REMIT_RUNTIMES_FROM_DISK',
  'REMIT_SNAPSHOT_INTERVAL',
  'REMIT_TELEMETRY',
]);

export async function envVariables(
  probes: DoctorProbes,
  _signal: AbortSignal,
): Promise<CheckResult> {
  const base = { category: 'env' as const, name: 'variables', durationMs: 0 };
  const unknown = Object.keys(probes.env)
    .filter((k) => k.startsWith('REMIT_') && !KNOWN.has(k))
    .sort();

  if (unknown.length === 0) {
    return { ...base, status: 'Pass', message: 'All REMIT_* environment variables recognized' };
  }
  return {
    ...base,
    status: 'Warning',
    message: `Unknown variable ${unknown.join(', ')} set`,
    fix: 'Remove unknown variable or check documentation for supported REMIT_* vars',
  };
}
