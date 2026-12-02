import { describe, expect, it } from 'vitest';
import { bindInvariantPolicy } from '../../../../src/verbs/prepare/bind-policy.js';
import { loadCheckoutConfig } from '../../../../src/verbs/prepare/prepare-scope.js';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { makeTempDir, rmrf } from '../../../../tools/test-helpers/temp-dir.js';
import { task, textOf } from '../../../helpers/capsule/prepared-authority.js';

describe('compiled invariant rules', () => {
  function bind(checks: NonNullable<ReturnType<typeof task>['policyChecks']>, existing: readonly string[] = []) {
    const checkout = makeTempDir('policy-bind-');
    try {
      const config = loadCheckoutConfig(checkout);
      const record = readDesignRecord(Buffer.from(textOf([task('T-01', { policyChecks: checks })])), 'approved.md');
      if (!config.ok || record.kind !== 'typed') throw new Error('The controlled policy fixture did not parse');
      return bindInvariantPolicy({ checkout, config: config.config, workflowType: 'feature', phase: 'review',
        snapshot: record.snapshot, includeDesignTasks: true, envelope: ['src/foo.ts'], authorityIds: [],
        captured: { entries: new Map(), byId: new Map(), ruleIds: new Set(existing) } });
    } finally {
      rmrf(checkout);
    }
  }

  const predicate = { kind: 'grep', pattern: 'FORBIDDEN' };
  const rule = { id: 'TASK-RULE', summary: 'Preserve the output.', enforcement: { mode: 'check' as const, check: predicate } };

  it('BindInvariantPolicy_ATaskRule_RecordsItsTaskAndSource', () => {
    const policy = bind([rule]);
    expect(policy.evaluator).toBe('invariant-diff-v1');
    expect(policy.rules.map(candidate => candidate.id)).toEqual(['SDLC-2', 'SDLC-3', rule.id]);
    expect(policy.rules.find(candidate => candidate.id === rule.id)).toMatchObject({
      taskId: 'T-01',
      source: { kind: 'design', reference: 'approved.md' },
      enforcement: { mode: 'check', tree: '{"kind":"grep","pattern":"FORBIDDEN"}' },
    });
  });

  it('BindInvariantPolicy_ARepeatedIdentifier_RefusesCompetingAuthority', () => {
    expect(() => bind([rule], [rule.id])).toThrow(/duplicates a rule/);
  });

  it('BindInvariantPolicy_OppositeChecksAtTheSameScope_RefusesBeforeSettlement', () => {
    expect(() => bind([rule, { ...rule, id: 'TASK-OPPOSITE', enforcement: {
      mode: 'check', check: { not: predicate },
    } }])).toThrow(/contradict each other/);
  });
});
