import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadRuntime } from '../../../../src/install/runtimes/load.js';

it('generic resolves the harness skill install directory', () => {
  const runtime = loadRuntime(resolve(import.meta.dirname, '../../../../content/harness/runtimes/generic.yaml'));
  expect(runtime.name).toBe('generic');
  expect(runtime.skillsInstallPath).toBe('~/.agents/skills');
});
