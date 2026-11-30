import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lowerBuiltInDefinition } from '../../../../src/verbs/prepare/pin-definition.js';
import { BUILT_IN_WORKFLOW_TYPES, builtInDefinition, kernelOf } from '../../../../src/workflow/definitions/built-in.js';
import { lexModule } from '../../../../tools/test-helpers/module-lexer.js';

/** Digests of the canonical kernels for harness-neutral built-in definitions. */
const PINNED_KERNELS = {
  feature: 'd04daebf9c96a973ed73c839eaaa2be2e430dc577d17a9b8977e01f4053a6f17',
  debug: '3505659d87d30ac44b93e7ebbc973d68ca9f84d1e6234de1742c7d1a90f77e01',
  refactor: '5a725a876723d998e79599ed317d6546a3e58452c7be383ceff93477e2f80681',
  oneshot: '28151b9ed8bdb787487bcb1dcee487fb29da2793392bdb0ff3a2df3c9414741a',
  discovery: '69614163264814830179ac9a764765747dcd2bb92144b6b962620cb8bad18d62',
};

describe('the source of the lowered kernel', () => {
  it('LowerDefinition_TheModule_ReadsTheDefinitionsAndNotTheMachine', () => {
    const file = new URL('../../../../src/verbs/prepare/pin-definition.ts', import.meta.url);
    const imports = lexModule(fs.readFileSync(file, 'utf8'), file.pathname).imports.map(({ specifier }) => specifier);
    expect(imports).toContain('../../workflow/definitions/built-in.js');
    expect(imports.some((specifier) => /\b(?:hsm-definitions|state-machine)\b/.test(specifier))).toBe(false);
  });

  it.each(BUILT_IN_WORKFLOW_TYPES)('LowerDefinition_%s_IsTheDefinitionWithoutItsExtension', (type) => {
    const lowered = lowerBuiltInDefinition(type);
    expect(lowered?.definition).toStrictEqual(kernelOf(builtInDefinition(type)));
    expect(Object.hasOwn(lowered?.definition ?? {}, 'remit')).toBe(false);
    expect(lowered?.definitionVersion).toBe(PINNED_KERNELS[type]);
  });
});
