import { describe, it, expect } from 'vitest';
import { WorkflowEventBase, WorkflowStartedData, TaskAssignedData, TaskCompletedData, TaskFailedData, GateExecutedData, WorkflowTransitionData, WorkflowFixCycleData, EventTypes, PhaseEnteredKindSchema, PhaseEnteredResolverSchema, ResolvedGateFamilySchema, PhaseEnteredPostureSchema, type EventType } from '../../../src/events/schemas.js';
import { WorkflowTypeSchema } from '../../../src/workflow/schemas.js';
import { KIND_OBLIGATIONS, resolveGateSet, type PhaseKind } from '../../../src/workflow/phase-kind.js';

describe('WorkflowEventBase', () => {
  it('should parse a valid base event with all fields', () => {
    const event = {
      streamId: 'my-workflow',
      sequence: 1,
      timestamp: '2025-01-15T10:00:00.000Z',
      type: 'workflow.started',
      correlationId: 'corr-123',
      causationId: 'cause-456',
      agentId: 'agent-1',
      source: 'remit',
      schemaVersion: '1.0',
      data: { featureId: 'my-feature' },
    };

    const parsed = WorkflowEventBase.parse(event);
    expect(parsed.streamId).toBe('my-workflow');
    expect(parsed.sequence).toBe(1);
    expect(parsed.type).toBe('workflow.started');
    expect(parsed.correlationId).toBe('corr-123');
    expect(parsed.causationId).toBe('cause-456');
    expect(parsed.agentId).toBe('agent-1');
    expect(parsed.source).toBe('remit');
    expect(parsed.schemaVersion).toBe('1.0');
    expect(parsed.data).toEqual({ featureId: 'my-feature' });
  });

  it('keeps agentId and omits the removed envelope fields', () => {
    const parsed = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.started',
      agentId: 'agent-1',
      agentRole: 'worker',
      tenantId: 'tenant-1',
      organizationId: 'org-1',
    });
    expect(parsed.agentId).toBe('agent-1');
    expect(parsed).not.toHaveProperty('agentRole');
    expect(parsed).not.toHaveProperty('tenantId');
    expect(parsed).not.toHaveProperty('organizationId');
  });

  it('should reject event missing required fields', () => {
    expect(() => WorkflowEventBase.parse({ sequence: 1, type: 'test' })).toThrow();
    expect(() => WorkflowEventBase.parse({ streamId: 'x', type: 'test' })).toThrow();
    expect(() => WorkflowEventBase.parse({ streamId: 'x', sequence: 1 })).toThrow();
  });

  it('should reject empty streamId', () => {
    expect(() =>
      WorkflowEventBase.parse({ streamId: '', sequence: 1, type: 'test' }),
    ).toThrow();
  });

  it('should reject non-positive sequence', () => {
    expect(() =>
      WorkflowEventBase.parse({ streamId: 'x', sequence: 0, type: 'test' }),
    ).toThrow();
    expect(() =>
      WorkflowEventBase.parse({ streamId: 'x', sequence: -1, type: 'test' }),
    ).toThrow();
  });

  it('should default schemaVersion to 1.0', () => {
    const event = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.started',
    });
    expect(event.schemaVersion).toBe('1.0');
  });

  it('should set default timestamp when not provided', () => {
    const event = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.started',
    });
    expect(event.timestamp).toBeDefined();
    expect(() => new Date(event.timestamp)).not.toThrow();
  });

  it('should accept event with only required fields', () => {
    const event = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.started',
    });
    expect(event.correlationId).toBeUndefined();
    expect(event.causationId).toBeUndefined();
    expect(event.agentId).toBeUndefined();
    expect(event.source).toBeUndefined();
  });
});

describe('WorkflowStartedData', () => {
  it('should parse valid WorkflowStarted data', () => {
    const data = WorkflowStartedData.parse({
      featureId: 'my-feature',
      workflowType: 'feature',
      designPath: 'docs/designs/my-feature.md',
    });
    expect(data.featureId).toBe('my-feature');
    expect(data.workflowType).toBe('feature');
    expect(data.designPath).toBe('docs/designs/my-feature.md');
  });

  it('should accept all workflow types', () => {
    for (const wfType of ['feature', 'debug', 'refactor']) {
      const data = WorkflowStartedData.parse({
        featureId: 'test',
        workflowType: wfType,
      });
      expect(data.workflowType).toBe(wfType);
    }
  });

  it('should reject empty workflow type', () => {
    expect(() =>
      WorkflowStartedData.parse({
        featureId: 'test',
        workflowType: '',
      }),
    ).toThrow();
  });

  it('StoredWorkflowType_ColdDecodeAcceptsButWriterAdmissionRefuses', () => {
    const stored = { featureId: 'test', workflowType: 'unregistered-type' };
    expect(WorkflowStartedData.parse(stored)).toEqual(stored);
    expect(() => WorkflowTypeSchema.parse(stored.workflowType)).toThrow();
    for (const workflowType of ['', 'Uppercase', '-leading', 'trailing-', 'two--parts', 'with space']) {
      expect(() => WorkflowStartedData.parse({ ...stored, workflowType })).toThrow();
    }
  });

  it('should allow optional designPath', () => {
    const data = WorkflowStartedData.parse({
      featureId: 'test',
      workflowType: 'debug',
    });
    expect(data.designPath).toBeUndefined();
  });
});

describe('TaskAssignedData', () => {
  it('should parse valid task assignment with worktree', () => {
    const data = TaskAssignedData.parse({
      taskId: 'task-001',
      title: 'Implement event store',
      branch: 'feat/event-store',
      worktree: '.worktrees/event-store',
      assignee: 'coder-agent',
    });
    expect(data.taskId).toBe('task-001');
    expect(data.title).toBe('Implement event store');
    expect(data.branch).toBe('feat/event-store');
    expect(data.worktree).toBe('.worktrees/event-store');
    expect(data.assignee).toBe('coder-agent');
  });

  it('should allow all optional fields', () => {
    const data = TaskAssignedData.parse({
      taskId: 'task-001',
      title: 'A task',
    });
    expect(data.branch).toBeUndefined();
    expect(data.worktree).toBeUndefined();
    expect(data.assignee).toBeUndefined();
  });
});

describe('TaskCompletedData', () => {
  it('should parse valid task completion with artifacts', () => {
    const data = TaskCompletedData.parse({
      taskId: 'task-001',
      artifacts: ['src/events/schemas.ts', 'src/__tests__/event-store/schemas.test.ts'],
      duration: 3600,
    });
    expect(data.taskId).toBe('task-001');
    expect(data.artifacts).toHaveLength(2);
    expect(data.duration).toBe(3600);
  });

  it('should allow optional fields', () => {
    const data = TaskCompletedData.parse({
      taskId: 'task-001',
    });
    expect(data.artifacts).toBeUndefined();
    expect(data.duration).toBeUndefined();
  });

  it('TaskCompletedData_WithProvenance_ParsesSuccessfully', () => {
    const data = {
      taskId: 'T-3',
      implements: ['DR-1', 'DR-2'],
      tests: [{ name: 'Reset_Valid_Resets', file: 'src/reset.test.ts' }],
      files: ['src/reset.ts'],
    };
    expect(TaskCompletedData.parse(data)).toMatchObject(data);
  });

  it('TaskCompletedData_WithoutProvenance_StillParsesSuccessfully', () => {
    const data = { taskId: 'T-1' };
    expect(TaskCompletedData.parse(data)).toMatchObject({ taskId: 'T-1' });
  });

  it('TaskCompletedData_PartialProvenance_ParsesSuccessfully', () => {
    const data = { taskId: 'T-2', implements: ['DR-1'] };
    expect(TaskCompletedData.parse(data)).toMatchObject(data);
  });
});

describe('TaskFailedData', () => {
  it('should parse valid task failure', () => {
    const data = TaskFailedData.parse({
      taskId: 'task-001',
      error: 'Build failed: type error in schemas.ts',
      diagnostics: { exitCode: 1, stderr: 'TS2322' },
    });
    expect(data.taskId).toBe('task-001');
    expect(data.error).toBe('Build failed: type error in schemas.ts');
    expect(data.diagnostics).toEqual({ exitCode: 1, stderr: 'TS2322' });
  });

  it('should allow optional diagnostics', () => {
    const data = TaskFailedData.parse({
      taskId: 'task-001',
      error: 'Unknown error',
    });
    expect(data.diagnostics).toBeUndefined();
  });
});

describe('GateExecutedData', () => {
  it('should parse valid gate execution', () => {
    const data = GateExecutedData.parse({
      gateName: 'build',
      layer: 'ci',
      passed: true,
      duration: 12.5,
      details: { exitCode: 0 },
    });
    expect(data.gateName).toBe('build');
    expect(data.layer).toBe('ci');
    expect(data.passed).toBe(true);
    expect(data.duration).toBe(12.5);
    expect(data.details).toEqual({ exitCode: 0 });
  });

  it('should allow optional fields', () => {
    const data = GateExecutedData.parse({
      gateName: 'lint',
      layer: 'local',
      passed: false,
    });
    expect(data.duration).toBeUndefined();
    expect(data.details).toBeUndefined();
  });
});

describe('EventTypes', () => {
  /**
   * Pins the count of registered event types. When you register an event type in
   * `events/schemas.ts`, change the count in the same edit.
   * The membership assertions catch a swap of one type for a different type, which keeps the count.
   */
  it('EventTypes_CountMatchesRegisteredTypes', () => {
    expect(EventTypes).toHaveLength(32);
    expect(EventTypes).toContain('admission.evidence-recorded');
    expect(EventTypes).toContain('onboard.requested');
    expect(EventTypes).toContain('onboard.executed');
    expect(EventTypes).toContain('phase.entered');
    expect(EventTypes).toContain('phase.exited');
    expect(EventTypes).toContain('export.requested');
    expect(EventTypes).toContain('export.executed');
    expect(EventTypes as readonly string[]).not.toContain('init.executed');
  });

  it('PhaseEnteredKind_CoversLiveKindsAndStoredMerge', () => {
    expect([...PhaseEnteredKindSchema.options].sort()).toEqual([...Object.keys(KIND_OBLIGATIONS), 'MERGE'].sort());
  });

  /**
   * `PhaseEnteredResolverSchema` is an inline `z.enum` in `events/schemas.ts`. The test pins it to
   * the resolver names that `KIND_OBLIGATIONS` uses, so a new binding without a schema edit fails.
   */
  it('PhaseEnteredResolver_MatchesKindObligationResolvers', () => {
    const resolversInUse = Array.from(
      new Set(
        Object.values(KIND_OBLIGATIONS)
          .map((o) => o.gates?.resolver)
          .filter((r): r is NonNullable<typeof r> => typeof r === 'string'),
      ),
    ).sort();
    expect([...PhaseEnteredResolverSchema.options].sort()).toEqual(resolversInUse);
  });

  /**
   * `ResolvedGateFamilySchema` is an inline `z.enum`. The test pins it to the families that
   * `resolveGateSet` returns across all kinds for a high-risk `feature` context.
   * The REVIEW kind returns a `review` gate only for a known workflow type or the high tier.
   */
  it('ResolvedGateFamily_MatchesResolverOutput', () => {
    const ctx = { riskTier: 'high', boundaryTouching: true, workflowType: 'feature' } as const;
    const familiesEmitted = new Set<string>();
    for (const kind of Object.keys(KIND_OBLIGATIONS) as PhaseKind[]) {
      for (const g of resolveGateSet(kind, ctx)) {
        familiesEmitted.add(g.family);
      }
    }
    expect([...ResolvedGateFamilySchema.options].sort()).toEqual([...familiesEmitted].sort());
  });

  /**
   * `PhaseEnteredPostureSchema` is an inline `z.enum`, so `events/schemas.ts` does not import
   * `runtime/agents/spec.ts`. The test pins it to the postures that `KIND_OBLIGATIONS` declares.
   */
  it('PhaseEnteredPosture_MatchesKindObligationPostures', () => {
    const posturesInUse = Array.from(
      new Set(Object.values(KIND_OBLIGATIONS).map((o) => o.posture)),
    ).sort();
    expect([...PhaseEnteredPostureSchema.options].sort()).toEqual(posturesInUse);
  });

  it('should include workflow-level types', () => {
    expect(EventTypes).toContain('workflow.started');
    expect(EventTypes).toContain('task.assigned');
  });

  it('should include task-level types', () => {
    expect(EventTypes).toContain('task.completed');
    expect(EventTypes).toContain('task.failed');
  });

  it('should include quality gate types', () => {
    expect(EventTypes).toContain('gate.executed');
  });

  it('should include workflow internal event types', () => {
    expect(EventTypes).toContain('workflow.transition');
    expect(EventTypes).toContain('workflow.fix-cycle');
  });

  it('should support type-safe assignment', () => {
    const eventType: EventType = 'workflow.started';
    expect(eventType).toBe('workflow.started');
  });
});

describe('WorkflowTransitionData', () => {
  it('WorkflowEventBase_WorkflowTransition_ParsesCorrectly', () => {
    const data = WorkflowTransitionData.parse({
      from: 'ideate',
      to: 'plan',
      trigger: 'design-approved',
      featureId: 'my-feature',
    });
    expect(data.from).toBe('ideate');
    expect(data.to).toBe('plan');
    expect(data.trigger).toBe('design-approved');
    expect(data.featureId).toBe('my-feature');
  });

  it('should parse event base with workflow.transition type', () => {
    const event = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.transition',
      data: { from: 'ideate', to: 'plan', trigger: 'approved', featureId: 'test' },
    });
    expect(event.type).toBe('workflow.transition');
  });
});

describe('WorkflowFixCycleData', () => {
  it('WorkflowEventBase_WorkflowFixCycle_ParsesCorrectly', () => {
    const data = WorkflowFixCycleData.parse({
      compoundStateId: 'feature-delegate-review',
      count: 2,
      featureId: 'my-feature',
    });
    expect(data.compoundStateId).toBe('feature-delegate-review');
    expect(data.count).toBe(2);
    expect(data.featureId).toBe('my-feature');
  });

  it('should parse event base with workflow.fix-cycle type', () => {
    const event = WorkflowEventBase.parse({
      streamId: 'my-workflow',
      sequence: 1,
      type: 'workflow.fix-cycle',
    });
    expect(event.type).toBe('workflow.fix-cycle');
  });
});

describe('Dead event types removed', () => {
  it('should not contain removed event types', () => {
    const removedTypes = [
      'phase.transitioned',
      'task.routed',
      'context.assembled',
      'gate.self-corrected',
      'remediation.started',
      'merge.executed',
      'worktree.created',
      'workflow.rehydrated',
      'workflow.plan-review-dispatched',
      'synthesize.requested',
      'session.machinery_consumed',
      'admission.requirement-resolved',
      'admission.transition-decided',
      'admission.contradiction-recorded',
      'cancel.requested',
    ];
    for (const type of removedTypes) {
      expect(EventTypes).not.toContain(type);
      expect(WorkflowEventBase.safeParse({ streamId: 'removed', sequence: 1, type }).success, type).toBe(false);
    }
  });
});
