/**
 * Process tests for `exarchos onboard --runtime claude`, run as the installed binary.
 * They assert only the stable results: the exit code and the retired hook binding counts in `<home>/.claude/settings.json`.
 * The list of applied steps changes with the doctor state of the host, so the tests do not read it.
 * `withHermeticEnv` gives each test a temporary `HOME` and a new git repository.
 * Thus `onboard` does not read or write the real home directory or the real repository.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { withHermeticEnv } from '../../helpers/hermetic.js';
import { runCli } from '../../helpers/cli-runner.js';

/** The time limit of one `onboard` run. It leaves room for a cold binary on a slow CI runner. */
const ONBOARD_TIMEOUT_MS = 60_000;

interface OnboardProbeResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs `exarchos onboard --runtime claude` in `cwd` with `HOME` set to `homeDir`.
 * `--runtime claude` bypasses the agent-host probe, so the result does not depend on the runner configuration.
 */
async function runOnboard(homeDir: string, cwd: string): Promise<OnboardProbeResult> {
  const result = await runCli({
    args: ['onboard', '--runtime', 'claude'],
    env: { HOME: homeDir, NON_INTERACTIVE: '1', CI: 'true' },
    cwd,
    timeout: ONBOARD_TIMEOUT_MS,
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

/**
 * Counts the `event` hooks in `<home>/.claude/settings.json` whose command contains `marker`.
 * An absent file gives 0.
 */
async function bindingCount(homeDir: string, event: string, marker: string): Promise<number> {
  const settingsPath = path.join(homeDir, '.claude', 'settings.json');
  let raw: string;
  try {
    raw = await fs.readFile(settingsPath, 'utf8');
  } catch {
    return 0;
  }
  const parsed = JSON.parse(raw) as {
    hooks?: Record<string, { hooks?: { command?: string }[] }[]>;
  };
  const groups = parsed.hooks?.[event] ?? [];
  let count = 0;
  for (const group of groups) {
    for (const hook of group.hooks ?? []) {
      if (typeof hook.command === 'string' && hook.command.includes(marker)) {
        count += 1;
      }
    }
  }
  return count;
}

const sessionStartBindingCount = (homeDir: string): Promise<number> =>
  bindingCount(homeDir, 'SessionStart', 'exarchos session-start');
const subagentStopBindingCount = (homeDir: string): Promise<number> =>
  bindingCount(homeDir, 'SubagentStop', 'exarchos subagent-stop');

describe('exarchos onboard --runtime claude (process-fidelity smoke)', () => {
  /** A first run succeeds without creating a Claude Code hook file. */
  it(
    'onboard_runtimeClaude_exitsZeroWithoutInstallingHooks',
    async () => {
      await withHermeticEnv(async (env) => {
        const result = await runOnboard(env.homeDir, env.gitDir);

        expect(
          result.exitCode,
          `onboard should exit 0 (drive the repo green); stderr=${result.stderr.slice(0, 800)}`,
        ).toBe(0);

        await expect(fs.stat(path.join(env.homeDir, '.claude', 'settings.json')))
          .rejects.toMatchObject({ code: 'ENOENT' });
      });
    },
    ONBOARD_TIMEOUT_MS + 10_000,
  );

  /** Repeating onboarding keeps both old hook bindings removed. */
  it(
    'onboard_idempotent_retiresSessionStartAndSubagentStop',
    async () => {
      await withHermeticEnv(async (env) => {
        const settingsPath = path.join(env.homeDir, '.claude', 'settings.json');
        await fs.mkdir(path.dirname(settingsPath), { recursive: true });
        await fs.writeFile(settingsPath, JSON.stringify({
          hooks: {
            SessionStart: [{ hooks: [{ command: 'exarchos session-start' }] }],
            SubagentStop: [{ hooks: [{ command: 'exarchos subagent-stop' }] }],
          },
        }));

        const first = await runOnboard(env.homeDir, env.gitDir);
        expect(
          first.exitCode,
          `first onboard should exit 0; stderr=${first.stderr.slice(0, 800)}`,
        ).toBe(0);

        const second = await runOnboard(env.homeDir, env.gitDir);
        expect(
          second.exitCode,
          `second onboard should exit 0; stderr=${second.stderr.slice(0, 800)}`,
        ).toBe(0);

        expect(await sessionStartBindingCount(env.homeDir)).toBe(0);
        expect(await subagentStopBindingCount(env.homeDir)).toBe(0);
      });
    },
    ONBOARD_TIMEOUT_MS * 2 + 10_000,
  );
});
