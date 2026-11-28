/**
 * Parity test for the read of one workflow between the CLI and the MCP transport.
 * The seed helper starts a workflow and appends two `task.assigned` rows in this process, then each transport reads it.
 * The contract key is `view.inspect`: the test calls `exarchos_view.inspect` through MCP and `exarchos describe` through the CLI.
 */
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vi, describe, it, expect } from 'vitest';
import { spawnMcpClient } from '../helpers/mcp-client.js';
import { runCli } from '../helpers/cli-runner.js';
import { seedEvents, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { normalize } from '../helpers/normalizers.js';
import { PARITY_CONTRACT, assertParity } from '../helpers/parity-contract.js';
import { extractEnvelope } from '../helpers/mcp-envelope.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/**
 * The binary that this checkout built. The test pins the MCP server and the CLI to it.
 * The `exarchos` on PATH can come from a different checkout, and then it hides a defect of this branch.
 */
const hostOs = process.platform === 'win32' ? 'windows' : process.platform;
const binaryExtension = process.platform === 'win32' ? '.exe' : '';
const WORKTREE_BINARY = path.resolve(
  __dirname,
  '..',
  '..',
  'dist',
  'bin',
  `exarchos-${hostOs}-${process.arch}${binaryExtension}`,
);

describe('parity: exarchos describe — CLI ↔ MCP', () => {
  /**
   * Both transports read the same state directory, so they see the same persisted state.
   * The seed store closes before the MCP server starts, and the MCP server stops before the CLI starts.
   * So no two processes open the store at the same time. `exarchos describe` is the top-level verb of `inspect`, and `--json` prints the envelope on stdout.
   * The binary reads `WORKFLOW_STATE_DIR`. The test also sets `EXARCHOS_STATE_DIR` to the same directory.
   */
  it('workflowDescribe_cliVsMcp_envelopesMatchAfterNormalize', async () => {
    await withHermeticEnv(async (env) => {
      const featureId = `parity-describe-${env.testId.slice(0, 8)}`;
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
        await seedEvents(store, featureId, [
          { type: 'task.assigned', data: { taskId: 't1', title: 'Task 1' } },
          { type: 'task.assigned', data: { taskId: 't2', title: 'Task 2' } },
        ]);
      });
      const mcp = await spawnMcpClient({
        command: WORKTREE_BINARY,
        args: ['mcp', '--operator'],
        stateDir: env.stateDir,
      });
      try {
        const mcpRaw = await mcp.client.callTool({
          name: 'exarchos_view',
          arguments: { action: 'inspect', featureId },
        });
        const mcpEnvelope = extractEnvelope(mcpRaw);

        await mcp.terminate();

        const cliResult = await runCli({
          command: WORKTREE_BINARY,
          args: ['describe', '--feature-id', featureId, '--json'],
          env: {
            WORKFLOW_STATE_DIR: env.stateDir,
            EXARCHOS_STATE_DIR: env.stateDir,
          },
        });
        expect(cliResult.exitCode).toBe(0);
        const cliEnvelope = JSON.parse(cliResult.stdout);

        const cliNorm = normalize(cliEnvelope);
        const mcpNorm = normalize(mcpEnvelope);
        const spec = PARITY_CONTRACT.find((s) => s.action === 'view.inspect');
        expect(spec).toBeDefined();
        assertParity(cliNorm, mcpNorm, spec!);
      } finally {
        await mcp.terminate();
      }
    });
  }, 30_000);
});
