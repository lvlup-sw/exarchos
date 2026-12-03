import { describe, it, expect } from 'vitest';
import { buildConfigDescription } from '../../../src/workflow/describe-config.js';
import { DEFAULTS, resolveConfig } from '../../../src/config/resolve.js';

describe('buildConfigDescription', () => {
  it('DescribeConfig_NoYml_AllDefaults', () => {
    const result = buildConfigDescription(DEFAULTS);
    expect(result.review.dimensions.D1.value).toBe('blocking');
    expect(result.review.dimensions.D1.source).toBe('default');
    expect('vcs' in result).toBe(false);
  });

  it('DescribeConfig_WithOverrides_SourceAnnotated', () => {
    const config = resolveConfig({ review: { dimensions: { D3: 'warning' } } });
    const result = buildConfigDescription(config);

    expect(result.review.dimensions.D3.value).toBe('warning');
    expect(result.review.dimensions.D3.source).toBe('.remit.yml');
    expect(result.review.dimensions.D1.source).toBe('default');
  });

  /** The top-level keys of the description must match the keys of `DEFAULTS`, so no section goes missing. */
  it('DescribeConfig_AllSectionsPresent', () => {
    const result = buildConfigDescription(DEFAULTS);
    expect(Object.keys(result).sort()).toEqual(Object.keys(DEFAULTS).sort());
  });

  /**
   * `tdd-compliance` defaults to `blocking: false`. The override must use `blocking: true`, so it
   * differs from the default and shows the `.remit.yml` source.
   */
  it('DescribeConfig_GateOverride_ShowsGateAndDimension', () => {
    const config = resolveConfig({
      review: { gates: { 'tdd-compliance': { blocking: true } } },
    });
    const result = buildConfigDescription(config);

    expect(result.review.gates['tdd-compliance'].blocking.value).toBe(true);
    expect(result.review.gates['tdd-compliance'].blocking.source).toBe('.remit.yml');
  });

  it('DescribeConfig_WorkflowDefaults_AllDefault', () => {
    const result = buildConfigDescription(DEFAULTS);
    expect(result.workflow.skipPhases.value).toEqual([]);
    expect(result.workflow.skipPhases.source).toBe('default');
    expect(result.workflow.maxPlanRevisions.value).toBe(1);
    expect(result.workflow.maxPlanRevisions.source).toBe('default');
  });

  it('DescribeConfig_WorkflowOverride_ShowsSource', () => {
    const config = resolveConfig({ workflow: { 'max-plan-revisions': 5 } });
    const result = buildConfigDescription(config);

    expect(result.workflow.maxPlanRevisions.value).toBe(5);
    expect(result.workflow.maxPlanRevisions.source).toBe('.remit.yml');
  });

  it('DescribeConfig_AgentsDefaults_AllDefault', () => {
    const result = buildConfigDescription(DEFAULTS);
    expect(result.agents.tierModels.value).toEqual({ low: 'haiku', medium: 'sonnet', high: 'opus' });
    expect(result.agents.tierModels.source).toBe('default');
  });

  it('DescribeConfig_AgentsOverride_ShowsSource', () => {
    const config = resolveConfig({ agents: { 'tier-models': { medium: 'opus' } } });
    const result = buildConfigDescription(config);

    expect(result.agents.tierModels.value).toEqual({ low: 'haiku', medium: 'opus', high: 'opus' });
    expect(result.agents.tierModels.source).toBe('.remit.yml');
  });
});
