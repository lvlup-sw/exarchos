/** Checks the installed binary's clean and upgrade paths in isolated host settings. */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';

const RETIRED_TESTGEN = { command: 'testgen-mcp', args: [] };
const OTHER_SERVER = { command: 'my-local-server', args: [] };
const CUSTOM_TESTGEN = { type: 'http', url: 'https://example.invalid/testgen' };
const RETIRED = { command: 'remit', args: ['mcp', '--operator'] };
const OTHER_HOOK = { type: 'command', command: 'my-own-check' };

function cli(env: HermeticEnv, args: string[]) {
  return runCli({
    args,
    cwd: env.gitDir,
    env: {
      HOME: env.homeDir,
      USERPROFILE: env.homeDir,
      WORKFLOW_STATE_DIR: env.stateDir,
      REMIT_PLUGIN_ROOT: '',
      CLAUDE_PLUGIN_ROOT: '',
    },
  });
}

async function repair(env: HermeticEnv, args: string[]): Promise<void> {
  const result = await cli(env, [...args, '--json']);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ success: true });
  expect(await readFile(path.join(env.gitDir, 'AGENTS.md'), 'utf8')).toContain('remit prepare');
}

async function checkRetirement(env: HermeticEnv): Promise<void> {
  const diagnostic = await cli(env, ['doctor', '--json']);
  expect(diagnostic.exitCode, diagnostic.stdout + diagnostic.stderr).toBe(0);
  const checks = JSON.parse(diagnostic.stdout).data.checks as { name: string; status: string }[];
  expect(checks).toContainEqual(expect.objectContaining({ name: 'onramp-block-drift', status: 'Pass' }));
}

async function seed(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value));
}

describe('CLI-only installed behavior', () => {
  it('onboards a clean home without creating a plugin hook or server config', async () => {
    await withHermeticEnv(async (env) => {
      await repair(env, ['onboard']);
      await checkRetirement(env);
      for (const file of [
        path.join(env.homeDir, '.claude.json'),
        path.join(env.homeDir, '.claude', 'settings.json'),
        path.join(env.gitDir, '.mcp.json'),
        path.join(env.gitDir, '.cursor', 'mcp.json'),
        path.join(env.gitDir, '.vscode', 'mcp.json'),
      ]) {
        await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' });
      }
      for (const command of ['mcp', 'session-start', 'session-end', 'subagent-stop', 'verify-worktree-boundary']) {
        const result = await cli(env, [command]);
        expect(result.exitCode, `retired command: ${command}`).not.toBe(0);
        expect(result.stderr).toContain('unknown command');
      }
    });
  }, 30_000);

  it('repairs upgraded settings and preserves unrelated wiring across a retry', async () => {
    await withHermeticEnv(async (env) => {
      const shared = { testgen: RETIRED_TESTGEN, remit: RETIRED, other: OTHER_SERVER };
      const custom = { remit: { type: 'http', url: 'https://example.invalid/custom' }, testgen: CUSTOM_TESTGEN };
      const userConfig = path.join(env.homeDir, '.claude.json');
      const otherProject = path.join(env.cwdDir, 'other-project');
      const stateConfig = path.join(env.homeDir, '.claude', 'settings.json');
      const localSettings = path.join(env.gitDir, '.claude', 'settings.local.json');
      const projectMcp = path.join(env.gitDir, '.mcp.json');
      const cursorMcp = path.join(env.gitDir, '.cursor', 'mcp.json');
      const vscodeMcp = path.join(env.gitDir, '.vscode', 'mcp.json');

      await seed(userConfig, {
        theme: 'dark',
        mcpServers: shared,
        projects: {
          [env.gitDir]: { mcpServers: shared, trusted: true },
          [otherProject]: { mcpServers: shared },
        },
      });
      await seed(stateConfig, {
        hooks: {
          SessionStart: [{ hooks: [{ type: 'command', command: 'remit session-start' }] }],
          SubagentStop: [{ matcher: '*', hooks: [{ type: 'command', command: 'remit subagent-stop' }, OTHER_HOOK] }],
        },
      });
      await seed(localSettings, {
        hooks: {
          PreToolUse: [{ hooks: [{ type: 'command', command: 'remit verify-worktree-boundary' }] }],
          PostToolUse: [{ hooks: [{ type: 'command', command: 'remit run-tests' }, OTHER_HOOK] }],
        },
      });
      await seed(projectMcp, { mcpServers: shared });
      await seed(cursorMcp, { mcpServers: { ...custom, 'remit-readonly': { command: 'remit', args: ['mcp'] } } });
      await seed(vscodeMcp, { servers: { ...shared, 'testgen-mcp': { command: 'testgen-mcp' } } });

      const diagnostic = await cli(env, ['doctor', '--json']);
      expect(JSON.parse(diagnostic.stdout).data.checks).toContainEqual(expect.objectContaining({
        name: 'onramp-block-drift', status: 'Warning',
      }));

      await repair(env, ['doctor', '--fix']);
      await checkRetirement(env);
      const files = [userConfig, stateConfig, localSettings, projectMcp, cursorMcp, vscodeMcp];
      const repaired = await Promise.all(files.map((file) => readFile(file, 'utf8')));
      expect(repaired.map((text) => JSON.parse(text))).toEqual([
        {
          theme: 'dark',
          mcpServers: { other: OTHER_SERVER },
          projects: {
            [env.gitDir]: { mcpServers: { other: OTHER_SERVER }, trusted: true },
            [otherProject]: { mcpServers: shared },
          },
        },
        {
          hooks: {
            SessionStart: [{ hooks: [{ type: 'command', command: 'remit session-start' }] }],
            SubagentStop: [{ matcher: '*', hooks: [{ type: 'command', command: 'remit subagent-stop' }, OTHER_HOOK] }],
          },
        },
        {
          hooks: {
            PreToolUse: [{ hooks: [{ type: 'command', command: 'remit verify-worktree-boundary' }] }],
            PostToolUse: [{ hooks: [{ type: 'command', command: 'remit run-tests' }, OTHER_HOOK] }],
          },
        },
        { mcpServers: { other: OTHER_SERVER } },
        { mcpServers: custom },
        { servers: { other: OTHER_SERVER } },
      ]);

      await repair(env, ['doctor', '--fix']);
      expect(await Promise.all(files.map((file) => readFile(file, 'utf8')))).toEqual(repaired);
    });
  }, 30_000);
});
