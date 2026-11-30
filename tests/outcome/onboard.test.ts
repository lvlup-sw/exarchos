/**
 * Outcome test for `exarchos onboard`, run as the compiled platform binary with an isolated HOME
 * and a new git repo.
 *
 * Onboarding removes retired Exarchos bindings and preserves other hook commands on repeat runs.
 */

import { describe, it, expect } from 'vitest';
import { withTmpHome } from './_helpers/tmp-home.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileAsync, SpawnFailure } from '../../tools/test-helpers/spawn.js';
import { rmrf } from '../../tools/test-helpers/temp-dir.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * The file name of the platform binary, in the `exarchos-<os>-<arch>` form that
 * `tools/release/build-binary.ts` writes. Windows adds `.exe`.
 */
function platformBinaryName(): string {
  const platform = os.platform();
  const arch = os.arch();
  const ext = platform === 'win32' ? '.exe' : '';
  const osPart =
    platform === 'darwin'
      ? 'darwin'
      : platform === 'win32'
        ? 'windows'
        : 'linux';
  const archPart = arch === 'arm64' ? 'arm64' : 'x64';
  return `exarchos-${osPart}-${archPart}${ext}`;
}

const CLI_BINARY = path.join(REPO_ROOT, 'dist', 'bin', platformBinaryName());

interface OnboardRun {
  status: number;
  stderr: string;
}

/**
 * Runs `exarchos onboard --runtime claude` with an isolated repo and HOME. `--runtime claude` skips
 * runtime detection, so the run is deterministic. `execFileAsync` rejects on a non-zero exit. This
 * function returns the status instead, so the test can assert on it with a clear message.
 */
async function runOnboard(home: string, cwd: string): Promise<OnboardRun> {
  try {
    await execFileAsync(CLI_BINARY, ['onboard', '--runtime', 'claude'], {
      env: {
        ...process.env,
        HOME: home,
        NON_INTERACTIVE: '1',
        CI: 'true',
        FORCE_COLOR: '0',
      },
      cwd,
      timeout: 60_000,
    });
    return { status: 0, stderr: '' };
  } catch (err) {
    if (err instanceof SpawnFailure) {
      return { status: err.status ?? 1, stderr: err.stderr };
    }
    return { status: 1, stderr: '' };
  }
}

/** Counts the hooks of `event` in `<home>/.claude/settings.json` whose command holds `marker`. */
function bindingCount(home: string, event: string, marker: string): number {
  const settingsPath = path.join(home, '.claude', 'settings.json');
  if (!fs.existsSync(settingsPath)) return 0;
  const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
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

describe('onboard outcome', () => {
  it('Onboard_claude_RemovesRetiredHooksAndPreservesOtherHooks', async () => {
    await withTmpHome(async (home) => {
      const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'exarchos-onboard-repo-'));
      try {
        await execFileAsync('git', ['init', '-q', repo]);
        const settingsDir = path.join(home, '.claude');
        fs.mkdirSync(settingsDir, { recursive: true });
        fs.writeFileSync(path.join(settingsDir, 'settings.json'), JSON.stringify({
          hooks: {
            SessionStart: [{ hooks: [{ type: 'command', command: 'exarchos session-start' }] }],
            SessionEnd: [{ hooks: [{ type: 'command', command: 'exarchos session-end' }] }],
            SubagentStop: [{ hooks: [
              { type: 'command', command: 'exarchos subagent-stop' },
              { type: 'command', command: 'echo user-owned-hook' },
            ] }],
          },
        }));

        for (let run = 0; run < 2; run += 1) {
          const result = await runOnboard(home, repo);
          expect(result.status, result.stderr.slice(0, 800)).toBe(0);
          expect(bindingCount(home, 'SessionStart', 'exarchos session-start')).toBe(0);
          expect(bindingCount(home, 'SessionEnd', 'exarchos session-end')).toBe(0);
          expect(bindingCount(home, 'SubagentStop', 'exarchos subagent-stop')).toBe(0);
          expect(bindingCount(home, 'SubagentStop', 'echo user-owned-hook')).toBe(1);
        }
      } finally {
        rmrf(repo);
      }
    });
  });
});
