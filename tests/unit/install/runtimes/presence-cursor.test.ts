import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadRuntime } from '../../../../src/install/runtimes/load.js';

it('cursor resolves the harness skill install directory', () => {
  const runtime = loadRuntime(resolve(import.meta.dirname, '../../../../content/harness/runtimes/cursor.yaml'));
  expect(runtime.name).toBe('cursor');
  expect(runtime.skillsInstallPath).toBe('~/.cursor/skills');
});
