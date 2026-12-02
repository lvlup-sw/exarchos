/**
 * Process tests for `remit onboard --runtime claude`, run as the installed binary.
 * Onboard writes the on-ramp block. It writes no MCP registration and no hook file.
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
 * Runs `remit onboard --runtime claude` in `cwd` with `HOME` set to `homeDir`.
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

/** Assert that the path is absent. */
async function absent(file: string): Promise<void> {
  await expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' });
}

describe('remit onboard --runtime claude (process-fidelity smoke)', () => {
  /** A first run succeeds without creating a Claude Code hook file. */
  it(
    'onboard_runtimeClaude_exitsZeroWithoutInstallingHooks',
    async () => {
      await withHermeticEnv(async (env) => {
        const result = await runOnboard(env.homeDir, env.gitDir);

        expect(
          result.exitCode,
          `onboard exit ${result.exitCode}; stderr=${result.stderr.slice(0, 800)}`,
        ).toBe(0);

        await absent(path.join(env.homeDir, '.claude', 'settings.json'));
        await absent(path.join(env.homeDir, '.claude.json'));
        await absent(path.join(env.gitDir, '.mcp.json'));
        expect(await fs.readFile(path.join(env.gitDir, 'AGENTS.md'), 'utf8')).toContain('remit prepare');
      });
    },
    ONBOARD_TIMEOUT_MS + 10_000,
  );

  /** A second run stays at exit 0 and still writes no hook file and no MCP server file. */
  it(
    'onboard_secondRun_writesNoHookFileAndNoMcpServer',
    async () => {
      await withHermeticEnv(async (env) => {
        const first = await runOnboard(env.homeDir, env.gitDir);
        expect(
          first.exitCode,
          `first onboard exit ${first.exitCode}; stderr=${first.stderr.slice(0, 800)}`,
        ).toBe(0);

        const second = await runOnboard(env.homeDir, env.gitDir);
        expect(
          second.exitCode,
          `second onboard exit ${second.exitCode}; stderr=${second.stderr.slice(0, 800)}`,
        ).toBe(0);

        await absent(path.join(env.homeDir, '.claude', 'settings.json'));
        await absent(path.join(env.homeDir, '.claude.json'));
        await absent(path.join(env.gitDir, '.mcp.json'));
        expect(await fs.readFile(path.join(env.gitDir, 'AGENTS.md'), 'utf8')).toContain('remit prepare');
      });
    },
    ONBOARD_TIMEOUT_MS * 2 + 10_000,
  );
});
