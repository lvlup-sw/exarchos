import { describe, expect, it } from 'vitest';
import { getAllWriters } from '../../../../../src/verbs/init/index.js';
import { makeStubWriterDeps } from '../../../../../src/verbs/init/probes.js';

describe('local skills setup in Cursor and Copilot', () => {
  it.each(['cursor', 'copilot'])('RuntimeConfigWriter_%s_SkipsHostConfiguration', async (runtime) => {
    const writer = getAllWriters().find((item) => item.runtime === runtime);
    expect(writer).toBeDefined();
    const deps = makeStubWriterDeps();
    await expect(writer!.write(deps, {
      projectRoot: deps.cwd(),
      nonInteractive: true,
      forceOverwrite: true,
    })).resolves.toEqual({
      runtime,
      status: 'skipped',
      componentsWritten: [],
    });
  });
});
