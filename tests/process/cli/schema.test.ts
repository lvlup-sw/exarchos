import { describe, it, expect } from 'vitest';
import { withHermeticEnv } from '../../helpers/hermetic.js';
import { runCli } from '../../helpers/cli-runner.js';

describe('remit schema', () => {
  /** Without a ref, `schema` prints a text listing of the verb group, not JSON. */
  it('schema_default_outputsToolList', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['schema'] });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toMatch(/^remit:/m);
      expect(result.stdout).toMatch(/prepare —/);
    });
  });

  /** With a verb name, `schema` prints the JSON Schema of that verb. */
  it('schema_ref_outputsValidJson', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['schema', 'feedback'] });
      expect(result.exitCode).toBe(0);
      const parsed: unknown = JSON.parse(result.stdout);
      expect(parsed).toMatchObject({ type: 'object' });
    });
  });

  it('describe returns the request and response schemas of the named action', async () => {
    await withHermeticEnv(async () => {
      const result = await runCli({ args: ['describe', 'feedback', '--json'] });
      expect(result.exitCode, result.stderr).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        success: true,
        data: { inputSchema: expect.any(Object), outputSchema: expect.any(Object) },
      });
    });
  });
});
