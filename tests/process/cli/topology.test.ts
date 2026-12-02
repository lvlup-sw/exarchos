import { describe, it, expect } from 'vitest';
import { withHermeticEnv } from '../../helpers/hermetic.js';
import { runCli } from '../../helpers/cli-runner.js';

describe('remit topology', () => {
  /** The topology command is gone. The CLI reports an unknown command and exits 1. */
  it('topology_default_isAnUnknownCommand', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['topology'] });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('unknown command');
    });
  });

  /** With `--json`, the same command returns the unknown-verb envelope. */
  it('topology_json_returnsUnknownTool', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['topology', 'feature', '--json'] });
      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stdout)).toMatchObject({
        success: false,
        error: { code: 'UNKNOWN_TOOL' },
      });
    });
  });
});
