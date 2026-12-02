/**
 * The verb-router effect provider is backed by the live effect ledger.
 */
import { describe, it, expect } from 'vitest';
import { EFFECT_OWNERSHIP, type EffectOwnershipRule } from '../../../../src/architecture/effect-ledger.js';
import { TOOL_REGISTRY } from '../../../../src/registry.js';
import {
  EFFECT_PROVIDERS,
  ProviderValidationError,
  assertValidProviders,
  ruleBacksProvider,
  validateEffectProviders,
  type EffectProvider,
} from '../../../../src/events/providers.js';

describe('effect-provider map — backed by the live effect ledger', () => {
  it('every provider is backed by exactly one live EFFECT_OWNERSHIP rule', () => {
    const verdict = validateEffectProviders();
    expect(verdict.ok).toBe(true);
    expect(verdict.diagnostics).toEqual([]);
  });

  it('names the registry group and the verb area', () => {
    expect(EFFECT_PROVIDERS.map((provider) => provider.tool)).toEqual([TOOL_REGISTRY[0]?.name]);
    expect(EFFECT_PROVIDERS.map((provider) => provider.area)).toEqual(['verbs/']);
  });

  it('assertValidProviders returns the map unchanged when clean', () => {
    expect(assertValidProviders()).toBe(EFFECT_PROVIDERS);
  });
});

describe('effect-provider map — drift detection', () => {
  const ownerFor = (tool: string): EffectProvider => {
    const provider = EFFECT_PROVIDERS.find((entry) => entry.tool === tool);
    if (!provider) throw new Error(`no provider for ${tool}`);
    return provider;
  };

  it('an UNBACKED provider is flagged', () => {
    const bogus: EffectProvider = { ...ownerFor('remit'), owner: 'ghost-owner' };
    const verdict = validateEffectProviders([bogus]);
    expect(verdict.ok).toBe(false);
    expect(verdict.diagnostics[0]?.code).toBe('UNBACKED_PROVIDER');
    expect(verdict.diagnostics[0]?.tool).toBe('remit');
  });

  it('a provider whose area no longer matches a ledger rule is UNBACKED', () => {
    const moved: EffectProvider = { ...ownerFor('remit'), area: 'nowhere/' };
    const verdict = validateEffectProviders([moved]);
    expect(verdict.ok).toBe(false);
    expect(verdict.diagnostics[0]?.code).toBe('UNBACKED_PROVIDER');
  });

  it('a DUPLICATE provider for one tool is flagged', () => {
    const remit = ownerFor('remit');
    const verdict = validateEffectProviders([remit, remit]);
    expect(verdict.diagnostics.some((diagnostic) => diagnostic.code === 'DUPLICATE_PROVIDER')).toBe(true);
  });

  it('assertValidProviders throws ProviderValidationError on drift', () => {
    const bogus: EffectProvider = { ...ownerFor('remit'), owner: 'ghost' };
    expect(() => assertValidProviders([bogus])).toThrow(ProviderValidationError);
  });
});

describe('ruleBacksProvider — the backing predicate', () => {
  const rule: EffectOwnershipRule = {
    effectClass: 'filesystem',
    match: 'verbs/',
    owner: 'orchestrate-fs',
    idempotency: 'x',
    compensation: 'y',
  };
  const provider: EffectProvider = {
    tool: 'remit',
    area: 'verbs/',
    owner: 'orchestrate-fs',
    effectClass: 'filesystem',
  };

  it('matches on effect class, owner, and area', () => {
    expect(ruleBacksProvider(rule, provider)).toBe(true);
  });

  it('rejects a class, owner, or area mismatch', () => {
    expect(ruleBacksProvider({ ...rule, owner: 'other' }, provider)).toBe(false);
    expect(ruleBacksProvider({ ...rule, match: 'verbs/sub/' }, provider)).toBe(false);
    expect(ruleBacksProvider({ ...rule, effectClass: 'process' }, provider)).toBe(false);
  });

  it('the live ledger contains one backing rule for each provider', () => {
    for (const entry of EFFECT_PROVIDERS) {
      const backing = EFFECT_OWNERSHIP.filter((candidate) => ruleBacksProvider(candidate, entry));
      expect(backing).toHaveLength(1);
    }
  });
});
