import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadRuntime } from '../../../../src/install/runtimes/load.js';

it('copilot resolves the harness skill install directory', () => {
  const runtime = loadRuntime(resolve(import.meta.dirname, '../../../../content/harness/runtimes/copilot.yaml'));
  expect(runtime.name).toBe('copilot');
  expect(runtime.skillsInstallPath).toBe('~/.copilot/skills');
});
