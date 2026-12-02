import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  buildSourceIdentity,
  CommitShaSchema,
  type RawSourceInputs,
} from '../../../../src/install/release/build-identity.js';
import { getActions } from '../../../../src/registry.js';
import { contractIdentityFromRegistry } from '../../../../tools/release/registry-identity.js';

const COMMIT = 'a'.repeat(40);

describe('buildSourceIdentity (P05-01 source provenance)', () => {
  it('SourceIdentity_IsDeterministic_And_OrderIndependent', () => {
    const a: RawSourceInputs = {
      commit: COMMIT,
      treeEntries: [
        { path: 'src/a.ts', content: 'export const a = 1;\n' },
        { path: 'src/b.ts', content: 'export const b = 2;\n' },
      ],
    };
    const b: RawSourceInputs = {
      commit: COMMIT,
      treeEntries: [...a.treeEntries].reverse(),
    };
    expect(buildSourceIdentity(a).treeDigest).toBe(buildSourceIdentity(b).treeDigest);
  });

  it('SourceIdentity_NormalizesLineEndings_AcrossPlatforms', () => {
    const lf = buildSourceIdentity({
      commit: COMMIT,
      treeEntries: [{ path: 'a.ts', content: 'x\ny\n' }],
    });
    const crlf = buildSourceIdentity({
      commit: COMMIT,
      treeEntries: [{ path: 'a.ts', content: 'x\r\ny\r\n' }],
    });
    expect(lf.treeDigest).toBe(crlf.treeDigest);
  });

  it('SourceIdentity_DifferentContent_ProducesDifferentDigest', () => {
    const one = buildSourceIdentity({ commit: COMMIT, treeEntries: [{ path: 'a', content: '1' }] });
    const two = buildSourceIdentity({ commit: COMMIT, treeEntries: [{ path: 'a', content: '2' }] });
    expect(one.treeDigest).not.toBe(two.treeDigest);
  });

  it('SourceIdentity_RejectsNonFullCommitSha', () => {
    expect(() => buildSourceIdentity({ commit: 'abc123', treeEntries: [{ path: 'a', content: '1' }] })).toThrow();
    expect(() => CommitShaSchema.parse('uncommitted')).toThrow();
    expect(CommitShaSchema.parse(COMMIT)).toBe(COMMIT);
  });
});

describe('contractIdentityFromRegistry', () => {
  const actions = getActions();

  it('ContractIdentity_IsDeterministic', () => {
    expect(contractIdentityFromRegistry([...actions].reverse())).toEqual(contractIdentityFromRegistry());
  });

  it('ContractIdentity_FoldsEveryVerb_AndCarriesProvenance', () => {
    const id = contractIdentityFromRegistry();
    expect(id.authorityCount).toBe(actions.length);
    expect(id.approvedBy).toBe('registry/v1');
    expect(id.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(contractIdentityFromRegistry(actions.slice(1)).digest).not.toBe(id.digest);
  });

  it('ContractIdentity_ChangesWhenARequestSchemaChanges', () => {
    const changed = actions.map(action => action.name === 'inspect'
      ? { ...action, schema: action.schema.extend({ extra: z.string().optional() }) }
      : action);
    expect(contractIdentityFromRegistry(changed).digest).not.toBe(contractIdentityFromRegistry().digest);
  });

  it('ContractIdentity_ChangesWhenAnActionContractChanges', () => {
    const changed = actions.map(action => action.name === 'inspect' && action.actionContract !== undefined
      ? { ...action, actionContract: { ...action.actionContract, replay: { kind: 'reject-replay' as const, because: 'changed verifier contract' } } }
      : action);
    const source = actions.find(action => action.name === 'inspect');
    expect(changed.find(action => action.name === 'inspect')?.actionContract).not.toEqual(source?.actionContract);
    expect(contractIdentityFromRegistry(changed).digest).not.toBe(contractIdentityFromRegistry().digest);
  });

  it('ContractIdentity_FailsClosed_WhenRegistryMalformed', () => {
    expect(() => contractIdentityFromRegistry([])).toThrow();
    expect(() => contractIdentityFromRegistry([...actions, ...actions])).toThrow(/duplicate verb/);
    const uncontracted = actions.map(({ actionContract, ...action }) => action);
    expect(() => contractIdentityFromRegistry(uncontracted)).toThrow(/missing action contract/);
  });
});
