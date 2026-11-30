// @oracle-sources: ../../../src/testgen/contract/operations.ts, ../../support/testgen/property.json, ../../support/testgen/advance.json, ../../support/testgen/vitest-property.json
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir, rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { runCli } from '../../../src/testgen/adapters/cli.js';
import { commandMetadata } from '../../../src/testgen/adapters/cli-metadata.js';
import { describeOperations, dispatch } from '../../../src/testgen/index.js';
import { dispatchInspection, type Emitter } from '../../../src/testgen/contract/operations.js';

it('derives CLI commands and errors from all operation definitions', () => {
  const { errors, operations } = describeOperations();
  expect(commandMetadata).toEqual({
    errors,
    operations: operations.map(({ name, description }) => ({ name, description })),
  });
});

it('preserves generation and inspection results through the CLI', async () => {
  const dir = makeTempDir('testgen space ');
  const file = join(dir, 'input file.json');
  const emit: Emitter = (input, kind) => input.propertyRef === 'broken-emitter'
    ? { ok: true }
    : dispatch(`generate_${kind}_tests`, input);
  try {
    const inspection = { files: [{ path: 'package.json', text: '{"scripts":{"test":"node --test"}}' }] };
    await writeFile(file, JSON.stringify(inspection));
    let inspected = '';
    expect(await runCli(['inspect_project', '--input', file, '--json'], (chunk) => { inspected += chunk; }, () => {})).toBe(0);
    expect(JSON.parse(inspected)).toEqual(dispatchInspection(inspection));
    for (const [fixture, name] of [
      ['property', 'generate_property_tests'],
      ['advance', 'generate_metamorphic_tests'],
      ['vitest-property', 'generate_property_tests'],
      ['vitest-metamorphic', 'generate_metamorphic_tests'],
      ['typed-property', 'generate_property_tests'],
      ['typed-metamorphic', 'generate_metamorphic_tests'],
      ['typed-differential', 'generate_differential_tests'],
      ['stateful-ledger', 'generate_stateful_tests'],
    ] as const) {
      const input = JSON.parse(await readFile(new URL(`../../support/testgen/${fixture}.json`, import.meta.url), 'utf8'));
      for (const [patch, expectedExit] of [
        [{}, 0],
        [{ cases: [], generation: undefined }, 2],
        [{ framework: 'TUnit' }, 3],
        [{ frameworkVersion: '1.2.12' }, 3],
        [{ propertyRef: 'broken-emitter' }, 1],
      ] as const) {
        const payload = JSON.parse(JSON.stringify({ ...input, ...patch }));
        await writeFile(file, JSON.stringify(payload));
        let stdout = '';
        let stderr = '';
        const exit = await runCli([name, '--input', file, '--json'], (s) => { stdout += s; }, (s) => { stderr += s; },
          (action, data) => dispatch(action, data, emit));
        expect(exit).toBe(expectedExit);
        expect(JSON.parse(stdout)).toEqual(dispatch(name, payload, emit));
        expect(stderr.length > 0).toBe(exit !== 0);
      }
    }
  } finally {
    await rmrfAsync(dir);
  }
});
