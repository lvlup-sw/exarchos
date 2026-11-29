import { describe, it, expect } from 'vitest';
import {
  ArtifactsSchema,
  SynthesisSchema,
  TaskStatusSchema,
  OneshotPhaseSchema,
  WorkflowTypeSchema,
  MergeOrchestratorStateSchema,
  FeaturePhaseSchema,
  readStoredPhase,
  GetInputSchema,
  AsOfSchema,
} from '../../../src/workflow/schemas.js';
import { z } from 'zod';

describe('TaskStatusSchema', () => {
  it('TaskStatusSchema_CompletedAlias_NormalizesToComplete', () => {
    const result = TaskStatusSchema.safeParse('completed');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('complete');
    }
  });

  it('TaskStatusSchema_Complete_ParsesUnchanged', () => {
    const result = TaskStatusSchema.safeParse('complete');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('complete');
    }
  });

  it('TaskStatusSchema_InvalidValue_Rejects', () => {
    const result = TaskStatusSchema.safeParse('done');
    expect(result.success).toBe(false);
  });
});

describe('ArtifactsSchema passthrough', () => {
  it('ArtifactsSchema_UnknownFields_PreservedThroughParse', () => {
    const input = {
      design: 'design.md',
      plan: 'plan.md',
      pr: null,
      rca: 'rca-doc.md',
    };
    const result = ArtifactsSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>).rca).toBe('rca-doc.md');
    }
  });

  it('ArtifactsSchema_FixDesignField_PreservedThroughParse', () => {
    const input = {
      design: null,
      plan: null,
      pr: null,
      fixDesign: 'fix-design.md',
    };
    const result = ArtifactsSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>).fixDesign).toBe('fix-design.md');
    }
  });
});

describe('SynthesisSchema passthrough', () => {
  it('SynthesisSchema_UnknownFields_PreservedThroughParse', () => {
    const input = {
      integrationBranch: null,
      mergeOrder: [],
      mergedBranches: [],
      prUrl: null,
      prFeedback: [],
      customField: 'value',
    };
    const result = SynthesisSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>).customField).toBe('value');
    }
  });
});

describe('PerformanceSLASchema', () => {
  it('PerformanceSLASchema_Valid_Parses', async () => {
    const { PerformanceSLASchema } = await import('../../../src/workflow/schemas.js');
    const input = { metric: 'p95', threshold: 100, unit: 'ms' };
    const result = PerformanceSLASchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('PerformanceSLASchema_InvalidUnit_Rejects', async () => {
    const { PerformanceSLASchema } = await import('../../../src/workflow/schemas.js');
    const input = { metric: 'p95', threshold: 100, unit: 'seconds' };
    const result = PerformanceSLASchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

describe('TestingStrategySchema', () => {
  it('TestingStrategySchema_ValidMinimal_Parses', async () => {
    const { TestingStrategySchema } = await import('../../../src/workflow/schemas.js');
    const input = { exampleTests: true, propertyTests: false, benchmarks: false };
    const result = TestingStrategySchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('TestingStrategySchema_WithProperties_Parses', async () => {
    const { TestingStrategySchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      exampleTests: true,
      propertyTests: true,
      benchmarks: false,
      properties: ['roundtrip', 'idempotence'],
    };
    const result = TestingStrategySchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('TestingStrategySchema_WithPerformanceSLAs_Parses', async () => {
    const { TestingStrategySchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      exampleTests: true,
      propertyTests: false,
      benchmarks: true,
      performanceSLAs: [
        { metric: 'p95', threshold: 100, unit: 'ms' },
        { metric: 'throughput', threshold: 5000, unit: 'ops/s' },
      ],
    };
    const result = TestingStrategySchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('TestingStrategySchema_MissingRequired_Rejects', async () => {
    const { TestingStrategySchema } = await import('../../../src/workflow/schemas.js');
    const input = { propertyTests: false, benchmarks: false };
    const result = TestingStrategySchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

describe('TaskSchema with testingStrategy', () => {
  it('TaskSchema_WithTestingStrategy_Parses', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-001',
      title: 'Implement parser',
      status: 'pending',
      testingStrategy: {
        exampleTests: true,
        propertyTests: true,
        benchmarks: false,
        properties: ['roundtrip'],
      },
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('TaskSchema_WithoutTestingStrategy_StillValid', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-002',
      title: 'Add logging',
      status: 'pending',
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  /** The strategy omits `exampleTests`, which is required. */
  it('TaskSchema_InvalidTestingStrategy_Rejects', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-003',
      title: 'Bad task',
      status: 'pending',
      testingStrategy: {
        propertyTests: true,
      },
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

describe('WorkflowStateSchema _esVersion field', () => {
  it('WorkflowStateSchema_EsVersionField_AcceptsVersion2', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      version: '1.1',
      workflowType: 'feature',
      featureId: 'test-feature',
      phase: 'ideate',
      createdAt: '2026-02-19T00:00:00Z',
      updatedAt: '2026-02-19T00:00:00Z',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [],
      worktrees: {},
      reviews: {},
      integration: null,
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
      _esVersion: 2,
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data._esVersion).toBe(2);
    }
  });

  it('WorkflowStateSchema_EsVersionField_OptionalForLegacy', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      version: '1.1',
      workflowType: 'feature',
      featureId: 'test-feature',
      phase: 'ideate',
      createdAt: '2026-02-19T00:00:00Z',
      updatedAt: '2026-02-19T00:00:00Z',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [],
      worktrees: {},
      reviews: {},
      integration: null,
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data._esVersion).toBeUndefined();
    }
  });

  it('WorkflowStateSchema_EsVersionField_RejectsNonInteger', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      version: '1.1',
      workflowType: 'feature',
      featureId: 'test-feature',
      phase: 'ideate',
      createdAt: '2026-02-19T00:00:00Z',
      updatedAt: '2026-02-19T00:00:00Z',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [],
      worktrees: {},
      reviews: {},
      integration: null,
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
      _esVersion: 1.5,
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it('WorkflowStateSchema_EsVersionField_RejectsZero', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      version: '1.1',
      workflowType: 'feature',
      featureId: 'test-feature',
      phase: 'ideate',
      createdAt: '2026-02-19T00:00:00Z',
      updatedAt: '2026-02-19T00:00:00Z',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [],
      worktrees: {},
      reviews: {},
      integration: null,
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
      _esVersion: 0,
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

describe('TaskSchema agent tracking fields', () => {
  it('TaskSchema_AgentId_AcceptsOptionalString', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-010',
      title: 'Extend state schema',
      status: 'in_progress',
      agentId: 'agent-abc-123',
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agentId).toBe('agent-abc-123');
    }
  });

  it('TaskSchema_AgentResumed_AcceptsOptionalBoolean', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-010',
      title: 'Extend state schema',
      status: 'in_progress',
      agentResumed: true,
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agentResumed).toBe(true);
    }
  });

  it('TaskSchema_LastExitReason_AcceptsOptionalString', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-010',
      title: 'Extend state schema',
      status: 'complete',
      lastExitReason: 'subtask_completed',
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.lastExitReason).toBe('subtask_completed');
    }
  });

  it('TaskSchema_BackwardCompatible_AcceptsWithoutNewFields', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      id: 'task-010',
      title: 'Extend state schema',
      status: 'pending',
    };
    const result = TaskSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agentId).toBeUndefined();
      expect(result.data.agentResumed).toBeUndefined();
      expect(result.data.lastExitReason).toBeUndefined();
    }
  });
});

describe('Oneshot workflow type and schema', () => {
  const baseOneshotFixture = {
    version: '1.1',
    workflowType: 'oneshot' as const,
    featureId: 'oneshot-test',
    phase: 'plan',
    createdAt: '2026-04-11T00:00:00Z',
    updatedAt: '2026-04-11T00:00:00Z',
    artifacts: { design: null, plan: null, pr: null },
    tasks: [],
    worktrees: {},
    reviews: {},
    integration: null,
    synthesis: {
      integrationBranch: null,
      mergeOrder: [],
      mergedBranches: [],
      prUrl: null,
      prFeedback: [],
    },
  };

  it('workflowTypeSchema_acceptsOneshot', async () => {
    const { WorkflowTypeSchema } = await import('../../../src/workflow/schemas.js');
    const result = WorkflowTypeSchema.safeParse('oneshot');
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe('oneshot');
    }
  });

  it('workflowTypeSchema_getValidWorkflowTypesIncludesOneshot', async () => {
    const { getValidWorkflowTypes } = await import('../../../src/workflow/schemas.js');
    expect(getValidWorkflowTypes()).toContain('oneshot');
  });

  it('oneshotStateSchema_acceptsValidState', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseOneshotFixture,
      oneshot: {
        synthesisPolicy: 'always',
        planSummary: 'Add a config flag',
      },
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.workflowType).toBe('oneshot');
      const oneshot = data.oneshot as Record<string, unknown> | undefined;
      expect(oneshot?.synthesisPolicy).toBe('always');
      expect(oneshot?.planSummary).toBe('Add a config flag');
    }
  });

  it('oneshotStateSchema_rejectsInvalidSynthesisPolicy', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseOneshotFixture,
      oneshot: {
        synthesisPolicy: 'maybe',
      },
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it('oneshotStateSchema_defaultsSynthesisPolicyToOnRequest', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseOneshotFixture,
      oneshot: {},
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      const oneshot = data.oneshot as Record<string, unknown> | undefined;
      expect(oneshot?.synthesisPolicy).toBe('on-request');
    }
  });

  it('oneshotStateSchema_oneshotFieldIsOptional', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const result = WorkflowStateSchema.safeParse(baseOneshotFixture);
    expect(result.success).toBe(true);
  });

  it('oneshotPhaseSchema_acceptsAllKnownPhases', () => {
    for (const phase of ['plan', 'implementing', 'synthesize', 'completed', 'cancelled']) {
      const result = OneshotPhaseSchema.safeParse(phase);
      expect(result.success).toBe(true);
    }
  });

  it('oneshotPhaseSchema_rejectsUnknownPhase', () => {
    expect(OneshotPhaseSchema.safeParse('bogus').success).toBe(false);
    expect(OneshotPhaseSchema.safeParse('').success).toBe(false);
    expect(OneshotPhaseSchema.safeParse('ideate').success).toBe(false);
  });

  /** `CustomWorkflowStateSchema` rejects the built-in `oneshot` type, and the oneshot schema rejects an unknown phase. */
  it('oneshotStateSchema_rejectsUnknownPhaseValue', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseOneshotFixture,
      phase: 'bogus-phase',
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

describe('WorkflowState integration', () => {
  it('WorkflowState_TasksWithTestingStrategy_Parses', async () => {
    const { WorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      version: '1.1',
      workflowType: 'feature',
      featureId: 'test-feature',
      phase: 'delegate',
      createdAt: '2026-02-17T00:00:00Z',
      updatedAt: '2026-02-17T00:00:00Z',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [
        {
          id: 'task-001',
          title: 'Implement parser',
          status: 'pending',
          testingStrategy: {
            exampleTests: true,
            propertyTests: true,
            benchmarks: false,
            properties: ['roundtrip', 'idempotence'],
          },
        },
        {
          id: 'task-002',
          title: 'Add logging',
          status: 'pending',
        },
      ],
      worktrees: {},
      reviews: {},
      integration: null,
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
    };
    const result = WorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      const task0 = result.data.tasks[0] as Record<string, unknown>;
      expect(task0.testingStrategy).toBeDefined();
    }
  });
});

describe('Discovery workflow type schema', () => {
  it('WorkflowTypeSchema_Discovery_Accepted', () => {
    expect(WorkflowTypeSchema.safeParse('discovery').success).toBe(true);
  });
});

describe('MergeOrchestratorStateSchema', () => {
  it('MergeOrchestratorStateSchema_ValidPendingState_Parses', () => {
    const input = {
      phase: 'pending',
      sourceBranch: 'feature/x',
      targetBranch: 'main',
    };
    const result = MergeOrchestratorStateSchema.parse(input);
    expect(result).toEqual(input);
  });

  it('MergeOrchestratorStateSchema_InvalidPhase_Rejects', () => {
    const result = MergeOrchestratorStateSchema.safeParse({
      phase: 'bogus',
      sourceBranch: 'a',
      targetBranch: 'b',
    });
    expect(result.success).toBe(false);
  });

  it('MergeOrchestratorStateSchema_PreflightFieldOptional_Parses', () => {
    const minimal = MergeOrchestratorStateSchema.safeParse({
      phase: 'pending',
      sourceBranch: 'feature/x',
      targetBranch: 'main',
    });
    expect(minimal.success).toBe(true);

    const withPreflight = MergeOrchestratorStateSchema.safeParse({
      phase: 'pending',
      sourceBranch: 'feature/x',
      targetBranch: 'main',
      preflight: { passed: true },
    });
    expect(withPreflight.success).toBe(true);
  });
});

describe('FeatureWorkflowStateSchema mergeOrchestrator field', () => {
  const baseFeatureFixture = {
    version: '1.1',
    workflowType: 'feature' as const,
    featureId: 'merge-orchestrator-feature',
    phase: 'delegate' as const,
    createdAt: '2026-04-26T00:00:00Z',
    updatedAt: '2026-04-26T00:00:00Z',
    artifacts: { design: null, plan: null, pr: null },
    tasks: [],
    worktrees: {},
    reviews: {},
    integration: null,
    synthesis: {
      integrationBranch: null,
      mergeOrder: [],
      mergedBranches: [],
      prUrl: null,
      prFeedback: [],
    },
  };

  it('FeatureWorkflowState_RoundTripsWithMergeOrchestratorField_Equal', async () => {
    const { FeatureWorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseFeatureFixture,
      mergeOrchestrator: {
        phase: 'pending' as const,
        sourceBranch: 'feat/x',
        targetBranch: 'main',
      },
    };
    const parsed = FeatureWorkflowStateSchema.parse(input);
    expect(parsed.mergeOrchestrator).toEqual(input.mergeOrchestrator);
  });

  it('FeatureWorkflowState_OmittedMergeOrchestrator_StillValid', async () => {
    const { FeatureWorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const result = FeatureWorkflowStateSchema.safeParse(baseFeatureFixture);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.mergeOrchestrator).toBeUndefined();
    }
  });

  it('FeatureWorkflowState_InvalidMergeOrchestratorPhase_Rejects', async () => {
    const { FeatureWorkflowStateSchema } = await import('../../../src/workflow/schemas.js');
    const input = {
      ...baseFeatureFixture,
      mergeOrchestrator: {
        phase: 'bogus',
        sourceBranch: 'feat/x',
        targetBranch: 'main',
      },
    };
    const result = FeatureWorkflowStateSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

/** The feature machine has no `merge-pending` substate. A persisted `merge-pending` phase still parses, and it reads as `delegate`. */
describe('FeaturePhaseSchema', () => {
  it('FeaturePhaseSchema_MergePending_ParsesAsDelegate', () => {
    const parsed = FeaturePhaseSchema.safeParse('merge-pending');
    expect(parsed.success).toBe(true);
    expect(parsed.data).toBe('delegate');
  });

  it('FeaturePhaseSchema_TypoInMergePending_Rejects', () => {
    expect(FeaturePhaseSchema.safeParse('merge-Pending').success).toBe(false);
    expect(FeaturePhaseSchema.safeParse('merge_pending').success).toBe(false);
  });
});

/** A stored or folded phase reads as the schema reads it, so the fold and the schema agree on a retired feature phase. */
describe('readStoredPhase', () => {
  it('ReadStoredPhase_FeatureMergePending_ReadsAsDelegate', () => {
    expect(readStoredPhase('feature', 'merge-pending')).toBe('delegate');
  });

  it('ReadStoredPhase_FeatureIdeate_ReadsAsPlan', () => {
    expect(readStoredPhase('feature', 'ideate')).toBe('plan');
  });

  it('ReadStoredPhase_LivePhase_IsUnchanged', () => {
    expect(readStoredPhase('feature', 'review')).toBe('review');
  });

  it('ReadStoredPhase_OtherWorkflowType_IsUnchanged', () => {
    expect(readStoredPhase('release-check', 'merge-pending')).toBe('merge-pending');
    expect(readStoredPhase(undefined, 'merge-pending')).toBe('merge-pending');
  });
});

/**
 * The descriptor lists the keys that a state update rejects with `RESERVED_FIELD`.
 * The `describe` output and the update guard both read it, so they cannot drift apart.
 */
describe('RESERVED_FIELDS_DESCRIPTOR (#1360)', () => {
  it('ReservedFieldsDescriptor_TopLevelImmutable_ListsAllFiveKeys', async () => {
    const { RESERVED_FIELDS_DESCRIPTOR } = await import('../../../src/workflow/schemas.js');

    expect(RESERVED_FIELDS_DESCRIPTOR.topLevelImmutable).toEqual([
      'phase',
      'workflowType',
      'featureId',
      'createdAt',
      'version',
    ]);

    expect(RESERVED_FIELDS_DESCRIPTOR.examples).toEqual(
      expect.arrayContaining(['_version', '_checkpoint.summary', '_eventHints']),
    );

    expect(RESERVED_FIELDS_DESCRIPTOR.alternateWritePaths.phase).toMatch(/exarchos settle/);
    expect(JSON.stringify(RESERVED_FIELDS_DESCRIPTOR.alternateWritePaths)).not.toMatch(/exarchos_workflow|exarchos_event/);
  });

  it('ReservedFieldsDescriptorSchema_AcceptsCanonicalShape', async () => {
    const { ReservedFieldsDescriptorSchema, RESERVED_FIELDS_DESCRIPTOR } = await import('../../../src/workflow/schemas.js');
    const result = ReservedFieldsDescriptorSchema.safeParse(RESERVED_FIELDS_DESCRIPTOR);
    expect(result.success).toBe(true);
  });
});

/** `asOf` is an optional bound on `get`: `untilSequence` or `untilTimestamp`. The schema rejects a value with both bounds. */
describe('AsOfSchema (T6, #1555)', () => {
  it('AsOfSchema_untilSequenceOnly_parses', () => {
    const result = AsOfSchema.safeParse({ untilSequence: 5 });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ untilSequence: 5 });
    }
  });

  it('AsOfSchema_untilTimestampOnly_parses', () => {
    const result = AsOfSchema.safeParse({ untilTimestamp: '2026-06-20T00:00:00.000Z' });
    expect(result.success).toBe(true);
  });

  it('AsOfSchema_bothBounds_rejects', () => {
    const result = AsOfSchema.safeParse({
      untilSequence: 5,
      untilTimestamp: '2026-06-20T00:00:00.000Z',
    });
    expect(result.success).toBe(false);
  });

  it('AsOfSchema_negativeSequence_rejects', () => {
    const result = AsOfSchema.safeParse({ untilSequence: -1 });
    expect(result.success).toBe(false);
  });
});

describe('GetInputSchema asOf (T6, #1555)', () => {
  it('GetInputSchema_asOfUntilSequence_parses', () => {
    const result = GetInputSchema.safeParse({
      featureId: 'my-feature',
      asOf: { untilSequence: 3 },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.asOf).toEqual({ untilSequence: 3 });
    }
  });

  it('GetInputSchema_asOfUntilTimestamp_parses', () => {
    const result = GetInputSchema.safeParse({
      featureId: 'my-feature',
      asOf: { untilTimestamp: '2026-06-20T12:00:00.000Z' },
    });
    expect(result.success).toBe(true);
  });

  it('GetInputSchema_asOfOmitted_parses', () => {
    const result = GetInputSchema.safeParse({ featureId: 'my-feature' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.asOf).toBeUndefined();
    }
  });

  it('GetInputSchema_asOfBothBounds_rejects', () => {
    const result = GetInputSchema.safeParse({
      featureId: 'my-feature',
      asOf: { untilSequence: 3, untilTimestamp: '2026-06-20T12:00:00.000Z' },
    });
    expect(result.success).toBe(false);
  });
});
