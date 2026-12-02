/** The release build exposes discovery and serves a workflow read through the CLI. */
import { describe, it, expect, beforeAll } from 'vitest';
import { fileURLToPath } from 'node:url';
import { ensureBinaryBuilt, findRepoRoot } from './_helpers.js';
import { runCli } from '../../helpers/cli-runner.js';

const REPO_ROOT = findRepoRoot(fileURLToPath(new URL('.', import.meta.url)));
let binaryPath: string;

beforeAll(async () => {
  ({ binaryPath } = await ensureBinaryBuilt(REPO_ROOT));
}, 120_000);

describe('Release binary CLI', () => {
  it('presents discovery without a stdio server command', async () => {
    const result = await runCli({ command: binaryPath, args: ['--json'] });
    expect(result.exitCode, result.stderr).toBe(0);
    const discovery = JSON.parse(result.stdout);
    expect(discovery.success).toBe(true);
    expect(discovery.data.commands.map((command: { name: string }) => command.name)).not.toContain('mcp');
  }, 30_000);

  it('responds to a workflow inspection in a clean store', async () => {
    const result = await runCli({ command: binaryPath, args: ['inspect', '--feature-id', 'unstarted', '--json'] });
    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      success: true,
      data: { featureId: 'unstarted', workflowExists: false },
    });
  }, 30_000);
});
