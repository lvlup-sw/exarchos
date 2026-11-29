import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lowerBuiltInDefinition } from '../../../../src/verbs/prepare/pin-definition.js';
import { BUILT_IN_WORKFLOW_TYPES, builtInDefinition, kernelOf } from '../../../../src/workflow/definitions/built-in.js';
import { lexModule } from '../../../../tools/test-helpers/module-lexer.js';

/** Digests of the canonical kernels recorded before the legacy executor retired. */
const PRE_RETIREMENT_KERNELS = {
  feature: 'a22adc8c4e0ac510f9ae05fffea77b252c91dc6a4d08dfd087c1c98fec046428',
  debug: '9baacc58a2ac48a7631b62ed54088ccd5658578200a25a0fd60b68d57f65bdfa',
  refactor: '43026d3d6759b5522666802dcd750bd2939eea9897ff1369dcb1ee1d575b86aa',
  oneshot: '3eb31cbf2e44da2d45ace758abc1b246d6ca27272ea35610b248ba55174389ee',
  discovery: '7c0f7ffdae1f8dd7a0a8181aa862857730cc3d9e2b1f8bac077cd25d406b69e0',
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
    expect(Object.hasOwn(lowered?.definition ?? {}, 'exarchos')).toBe(false);
    expect(lowered?.definitionVersion).toBe(PRE_RETIREMENT_KERNELS[type]);
  });
});
