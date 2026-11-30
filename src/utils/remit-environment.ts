/** Public process settings. Build-time defines and generated template names keep their original spelling. */
export const RUNTIME_SETTINGS: readonly string[] = [
  'ALLOW_STORE_DIVERGENCE', 'CACHE_DIR', 'CLI', 'CLI_ENVELOPE', 'DISABLE_CACHE_HINTS',
  'INSTALL_STATE_DIR', 'LOG_LEVEL', 'MAX_CACHE_ENTRIES', 'MAX_IDEMPOTENCY_KEYS',
  'OUTPUT_VALIDATE', 'PLUGIN_ROOT', 'PREFLIGHT_DEBUG', 'PROJECT_ROOT', 'SNAPSHOT_INTERVAL',
  'TASKS_DIR', 'TEAMS_DIR', 'TELEMETRY',
];

/** Normalize at the process boundary, before the first subsystem reads its configuration. */
export function applyRemitEnvironment(env: NodeJS.ProcessEnv): void {
  for (const setting of RUNTIME_SETTINGS) {
    const value = env[`REMIT_${setting}`];
    if (value !== undefined) env[`EXARCHOS_${setting}`] = value;
  }
}
