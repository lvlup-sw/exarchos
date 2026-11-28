import { describe, it, expect } from 'vitest';
import { withHermeticEnv } from '../../helpers/hermetic.js';
import { runCli } from '../../helpers/cli-runner.js';

describe('exarchos topology', () => {
  it('topology_default_explainsRetirement', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['topology'] });
      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain('ACTION_RETIRED');
      expect(result.stderr).toContain('exarchos describe');
    });
  });

  it('topology_workflowType_returnsRetiredEnvelope', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['topology', 'feature', '--json'] });
      expect(result.exitCode).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({
        success: false,
        error: { code: 'ACTION_RETIRED' },
      });
    });
  });
});
