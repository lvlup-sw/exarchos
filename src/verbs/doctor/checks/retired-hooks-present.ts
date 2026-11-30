/** Reports Remit hook bindings that an older install left in Claude Code settings. */

import type { CheckFn } from './__shared__/make-stub-probes.js';
import {
  legacyHookSettingsPaths,
  RETIRED_HOOKS_CHECK_NAME,
  settingsHasRetiredHooks,
} from '../../onboard/hooks.js';

export const retiredHooksPresent: CheckFn = async (probes) => {
  const start = Date.now();
  const base = { category: 'agent' as const, name: RETIRED_HOOKS_CHECK_NAME };
  const home = probes.env.HOME ?? probes.env.USERPROFILE ?? '';

  for (const path of legacyHookSettingsPaths(home, probes.repoRoot)) {
    let raw: string;
    try {
      raw = await probes.fs.readFile(path);
    } catch {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        ...base,
        status: 'Skipped',
        reason: `Settings at ${path} are not valid JSON`,
        message: `Cannot verify retired hooks in ${path}`,
        durationMs: Date.now() - start,
      };
    }
    if (settingsHasRetiredHooks(parsed)) {
      return {
        ...base,
        status: 'Warning',
        message: `Retired Remit hooks are still installed in ${path}`,
        fix: 'Run remit onboard or remit doctor --fix to remove the retired hooks',
        durationMs: Date.now() - start,
      };
    }
  }

  return {
    ...base,
    status: 'Pass',
    message: 'No retired Remit hooks installed',
    durationMs: Date.now() - start,
  };
};
