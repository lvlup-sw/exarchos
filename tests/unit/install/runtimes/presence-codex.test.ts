import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadRuntime } from '../../../../src/install/runtimes/load.js';

it('codex resolves the harness skill install directory', () => {
  const runtime = loadRuntime(resolve(import.meta.dirname, '../../../../content/harness/runtimes/codex.yaml'));
  expect(runtime.name).toBe('codex');
  expect(runtime.skillsInstallPath).toBe('$HOME/.agents/skills');
});
