import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadRuntime } from '../../../../src/install/runtimes/load.js';

it('opencode resolves the harness skill install directory', () => {
  const runtime = loadRuntime(resolve(import.meta.dirname, '../../../../content/harness/runtimes/opencode.yaml'));
  expect(runtime.name).toBe('opencode');
  expect(runtime.skillsInstallPath).toBe('~/.config/opencode/skills');
});
