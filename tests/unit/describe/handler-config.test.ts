import { describe, it, expect } from 'vitest';
import { handleDescribe } from '../../../src/describe/handler.js';
import { DEFAULTS, resolveConfig } from '../../../src/config/resolve.js';
import { TOOL_REGISTRY } from '../../../src/registry.js';

const workflowActions = TOOL_REGISTRY.find(t => t.name === 'remit')!.actions;

describe('handleDescribe — config wiring (R8)', () => {
  it('describe_ConfigTrue_ReturnsAnnotatedConfig', async () => {
    const projectConfig = resolveConfig({
      agents: { 'tier-models': { low: 'sonnet' } },
      workflow: { 'max-plan-revisions': 5 },
    });

    const result = await handleDescribe(
      { config: true },
      workflowActions,
      { projectConfig },
    );

    expect(result.success).toBe(true);
    const data = result.data as Record<string, unknown>;
    expect(data.config).toBeDefined();

    const config = data.config as Record<string, unknown>;
    expect(config.vcs).toBeUndefined();
    const agents = config.agents as Record<string, unknown>;
    const tierModels = agents.tierModels as { value: Record<string, string>; source: string };
    expect(tierModels.value.low).toBe('sonnet');
    expect(tierModels.source).toBe('.remit.yml');

    const workflow = config.workflow as Record<string, unknown>;
    const maxPlanRevisions = workflow.maxPlanRevisions as { value: number; source: string };
    expect(maxPlanRevisions.value).toBe(5);
    expect(maxPlanRevisions.source).toBe('.remit.yml');
  });

  it('describe_ConfigTrue_NoProjectConfig_ReturnsMessage', async () => {
    const result = await handleDescribe(
      { config: true },
      workflowActions,
      { includeStateSchema: true },
    );

    expect(result.success).toBe(true);
    const data = result.data as Record<string, unknown>;
    expect(data.config).toBeDefined();

    const config = data.config as Record<string, unknown>;
    expect(config.message).toContain('No .remit.yml');
  });

  it('describe_ConfigTrueWithDefaults_AllSourcesAreDefault', async () => {
    const result = await handleDescribe(
      { config: true },
      workflowActions,
      { projectConfig: DEFAULTS },
    );

    expect(result.success).toBe(true);
    const data = result.data as Record<string, unknown>;
    const config = data.config as Record<string, unknown>;
    const workflow = config.workflow as Record<string, unknown>;
    const maxPlanRevisions = workflow.maxPlanRevisions as { value: number; source: string };
    expect(maxPlanRevisions.value).toBe(1);
    expect(maxPlanRevisions.source).toBe('default');
  });

  /**
   * The request asks for an action description and omits `config`.
   */
  it('describe_ConfigFalseOrAbsent_NoConfigInResponse', async () => {
    const result = await handleDescribe(
      { actions: ['feedback'] },
      workflowActions,
      { projectConfig: DEFAULTS },
    );

    expect(result.success).toBe(true);
    const data = result.data as Record<string, unknown>;
    expect(data.config).toBeUndefined();
    expect(data.feedback).toBeDefined();
  });

  it('describe_ConfigWithActions_ReturnsBoth', async () => {
    const projectConfig = resolveConfig({ workflow: { 'max-plan-revisions': 2 } });

    const result = await handleDescribe(
      { config: true, actions: ['feedback'] },
      workflowActions,
      { projectConfig },
    );

    expect(result.success).toBe(true);
    const data = result.data as Record<string, unknown>;
    expect(data.config).toBeDefined();
    expect(data.feedback).toBeDefined();

    const config = data.config as Record<string, unknown>;
    const workflow = config.workflow as Record<string, unknown>;
    const maxPlanRevisions = workflow.maxPlanRevisions as { value: number; source: string };
    expect(maxPlanRevisions.value).toBe(2);
    expect(maxPlanRevisions.source).toBe('.remit.yml');
  });
});
