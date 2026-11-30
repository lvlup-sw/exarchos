import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { currentCompilerName } from '../../../src/contract/capsule/compiler-policy.js';
import { hasImportedBundle, importedNamespace, withImportedCompilers } from '../../../src/contract/capsule/imported-compilers.js';

it('limits archived compiler identities and exact custody bytes to their selected store', async () => {
  const compiler = 'prior-prepare-8-vcs';
  const bytes = Buffer.from('pinned bundle bytes');
  const bundle = createHash('sha256').update(bytes).digest('hex');
  const check = async () => {
    await Promise.resolve();
    return [currentCompilerName(compiler), importedNamespace(compiler), hasImportedBundle(compiler, bytes), hasImportedBundle(compiler, Buffer.from('changed'))];
  };
  const results = await Promise.all([
    withImportedCompilers([{ compiler, bundle }], check),
    withImportedCompilers([], check),
  ]);
  expect(results).toEqual([['remit-prepare-8-vcs', 'prior', true, false], [compiler, undefined, false, false]]);
  expect(importedNamespace(compiler)).toBeUndefined();
});
