import { expect, it } from 'vitest';
import { RuntimeMapSchema } from '../../../../src/install/runtimes/types.js';

const descriptor = {
  name: 'generic',
  capabilities: {},
  skillsInstallPath: '~/.agents/skills',
  detection: { binaries: [], envVars: [] },
};

it('validates installation paths, detection hints and opt-in command aliases', () => {
  expect(RuntimeMapSchema.parse(descriptor)).toEqual(descriptor);
  const withAliases = {
    ...descriptor, commandsInstallPath: '~/.example/commands',
    capabilities: { canonicalCommandAliases: true },
  };
  expect(RuntimeMapSchema.parse(withAliases)).toEqual(withAliases);
  expect(RuntimeMapSchema.safeParse({ ...descriptor, skillsInstallPath: null }).success).toBe(false);
});

it('rejects removed rendering configuration and capability typos', () => {
  expect(RuntimeMapSchema.safeParse({ ...descriptor, placeholders: {} }).success).toBe(false);
  expect(RuntimeMapSchema.safeParse({ ...descriptor, capabilities: { canonicalCommandAlias: true } }).success).toBe(false);
});
