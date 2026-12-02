import { z } from 'zod';
import { describe, it, expect, afterEach } from 'vitest';
import { zodToJsonSchema } from '../../../src/utils/json-schema.js';
import { EVENT_NAME_MIGRATION_NOTE, MalformedEventNameError } from '../../../src/events/event-name.js';
import {
  CommandResolvedEventSchema,
  EVENT_DATA_SCHEMAS,
  EVENT_EMISSION_REGISTRY,
  EvalCaseCompletedData,
  EvalRunCompletedData,
  EvalRunStartedData,
  EventTypes,
  ExecutionSettledData,
  getValidEventTypes,
  isBuiltInEventType,
  serializeEventCatalog,
  TaskAssignedData,
  TaskCompletedData,
  TaskFailedData,
  WorkflowEventBase,
} from '../../../src/events/schemas.js';
import { registerEventType, unregisterEventType } from '../../../tools/test-helpers/events/registry-fixture.js';
import { SETTLEMENT_OUTCOMES } from '../../../src/verbs/settle/adjudicate.js';
import { randomUUID } from 'node:crypto';

describe('EVENT_EMISSION_REGISTRY', () => {
  it('EventEmissionRegistry_EveryBuiltInHasAnActiveWriter', () => {
    expect(Object.keys(EVENT_EMISSION_REGISTRY).sort()).toEqual([...EventTypes].sort());
    for (const eventType of EventTypes) {
      expect(EVENT_EMISSION_REGISTRY[eventType], eventType).toBe('auto');
    }
  });

  it('EventEmissionRegistry_AutoEvents_IncludesWorkflowAndTask', () => {
    const autoSpotChecks: Array<typeof EventTypes[number]> = [
      'workflow.started',
      'workflow.transition',
      'task.completed',
      'gate.executed',
      'state.patched',
    ];
    for (const eventType of autoSpotChecks) {
      expect(EVENT_EMISSION_REGISTRY[eventType]).toBe('auto');
    }
    expect(EVENT_EMISSION_REGISTRY['task.failed']).toBe('auto');
    expect(EVENT_EMISSION_REGISTRY['workflow.fix-cycle']).toBe('auto');
  });
});

describe('EVENT_DATA_SCHEMAS', () => {
  /**
   * State patches keep their generic object payload. Every other active type has a schema.
   */
  it('EventDataSchemas_AllEventTypes_HaveEntry', () => {
    const schemaKeys = Object.keys(EVENT_DATA_SCHEMAS);
    expect(schemaKeys.sort()).toEqual(EventTypes.filter((type) => type !== 'state.patched').sort());
  });

  it('EventDataSchemas_ValidData_ParsesSuccessfully', () => {
    const validDataSamples: Partial<Record<string, Record<string, unknown>>> = {
      'workflow.started': { featureId: 'f1', workflowType: 'feature' },
      'task.assigned': { taskId: 't1', title: 'Test task' },
      'task.completed': { taskId: 't1' },
      'task.failed': { taskId: 't1', error: 'something broke' },
    };

    for (const [eventType, data] of Object.entries(validDataSamples)) {
      const schema = EVENT_DATA_SCHEMAS[eventType as typeof EventTypes[number]];
      expect(schema, eventType).toBeDefined();
      expect(schema?.safeParse(data).success, eventType).toBe(true);
    }
  });
});

describe('EvalRunStartedData', () => {
  it('EvalRunStartedData_ValidPayload_Parses', () => {
    const result = EvalRunStartedData.safeParse({
      runId: crypto.randomUUID(),
      suiteId: 'delegation',
      trigger: 'local',
      caseCount: 10,
    });
    expect(result.success).toBe(true);
  });

  it('EvalRunStartedData_MissingRunId_Fails', () => {
    const result = EvalRunStartedData.safeParse({
      suiteId: 'delegation',
      trigger: 'local',
      caseCount: 10,
    });
    expect(result.success).toBe(false);
  });

  it('EvalRunStartedData_InvalidTrigger_Fails', () => {
    const result = EvalRunStartedData.safeParse({
      runId: crypto.randomUUID(),
      suiteId: 'delegation',
      trigger: 'unknown',
      caseCount: 10,
    });
    expect(result.success).toBe(false);
  });

  it('EvalRunStartedData_WithOptionalLayer_Parses', () => {
    const result = EvalRunStartedData.safeParse({
      runId: crypto.randomUUID(),
      suiteId: 'delegation',
      trigger: 'local',
      caseCount: 10,
      layer: 'regression',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.layer).toBe('regression');
    }
  });
});

describe('EvalCaseCompletedData', () => {
  it('EvalCaseCompletedData_ValidPayload_Parses', () => {
    const result = EvalCaseCompletedData.safeParse({
      runId: crypto.randomUUID(),
      caseId: 'case-001',
      suiteId: 'delegation',
      passed: true,
      score: 0.95,
      assertions: [
        { name: 'check-output', type: 'exact-match', passed: true, score: 0.95, reason: 'matched' },
      ],
      duration: 1200,
    });
    expect(result.success).toBe(true);
  });

  it('EvalCaseCompletedData_ScoreOutOfRange_Fails', () => {
    const result = EvalCaseCompletedData.safeParse({
      runId: crypto.randomUUID(),
      caseId: 'case-001',
      suiteId: 'delegation',
      passed: true,
      score: 1.5,
      assertions: [],
      duration: 1200,
    });
    expect(result.success).toBe(false);
  });

  it('EvalCaseCompletedData_EmptyAssertions_Parses', () => {
    const result = EvalCaseCompletedData.safeParse({
      runId: crypto.randomUUID(),
      caseId: 'case-001',
      suiteId: 'delegation',
      passed: true,
      score: 1.0,
      assertions: [],
      duration: 500,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.assertions).toEqual([]);
    }
  });
});

describe('EvalRunCompletedData', () => {
  it('EvalRunCompletedData_ValidPayload_Parses', () => {
    const result = EvalRunCompletedData.safeParse({
      runId: crypto.randomUUID(),
      suiteId: 'delegation',
      total: 10,
      passed: 8,
      failed: 2,
      avgScore: 0.85,
      duration: 5000,
      regressions: ['case-003'],
    });
    expect(result.success).toBe(true);
  });

  it('EvalRunCompletedData_NegativeFailed_Fails', () => {
    const result = EvalRunCompletedData.safeParse({
      runId: crypto.randomUUID(),
      suiteId: 'delegation',
      total: 10,
      passed: 8,
      failed: -1,
      avgScore: 0.85,
      duration: 5000,
      regressions: [],
    });
    expect(result.success).toBe(false);
  });
});

describe('WorkflowEventBase — eval event types', () => {
  it('WorkflowEventBase_EvalRunStartedType_Parses', () => {
    const event = WorkflowEventBase.safeParse({
      streamId: 'eval-stream',
      sequence: 1,
      type: 'eval.run.started',
      data: {
        runId: crypto.randomUUID(),
        suiteId: 'delegation',
        trigger: 'local',
        caseCount: 5,
      },
    });
    expect(event.success).toBe(true);
  });

  it('WorkflowEventBase_EvalCaseCompletedType_Parses', () => {
    const event = WorkflowEventBase.safeParse({
      streamId: 'eval-stream',
      sequence: 2,
      type: 'eval.case.completed',
      data: {
        runId: crypto.randomUUID(),
        caseId: 'case-001',
        suiteId: 'delegation',
        passed: true,
        score: 1.0,
        assertions: [],
        duration: 100,
      },
    });
    expect(event.success).toBe(true);
  });

  it('WorkflowEventBase_EvalRunCompletedType_Parses', () => {
    const event = WorkflowEventBase.safeParse({
      streamId: 'eval-stream',
      sequence: 3,
      type: 'eval.run.completed',
      data: {
        runId: crypto.randomUUID(),
        suiteId: 'delegation',
        total: 5,
        passed: 5,
        failed: 0,
        avgScore: 1.0,
        duration: 3000,
        regressions: [],
      },
    });
    expect(event.success).toBe(true);
  });
});

describe('WorkflowEventBase max-length constraints', () => {
  const validBase = {
    streamId: 'test-stream',
    sequence: 1,
    type: 'workflow.started' as const,
  };

  it('WorkflowEventBase_OversizedStreamId_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      streamId: 'a'.repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_MaxLengthStreamId_PassesValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      streamId: 'a'.repeat(100),
    });
    expect(result.success).toBe(true);
  });

  it('WorkflowEventBase_OversizedAgentId_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      agentId: 'a'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_OversizedCorrelationId_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      correlationId: 'a'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_ValidEvent_StillPasses', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      correlationId: 'corr-123',
      causationId: 'cause-456',
      agentId: 'agent-789',
      source: 'test-runner',
      schemaVersion: '1.0',
      idempotencyKey: 'key-abc',
      data: { key: 'value' },
    });
    expect(result.success).toBe(true);
  });

  it('WorkflowEventBase_OversizedCausationId_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      causationId: 'a'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_OversizedSource_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      source: 'a'.repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_OversizedSchemaVersion_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      schemaVersion: 'a'.repeat(21),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_OversizedIdempotencyKey_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      idempotencyKey: 'a'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_EmptyAgentId_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      agentId: '',
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_EmptyIdempotencyKey_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      idempotencyKey: '',
    });
    expect(result.success).toBe(false);
  });

  it('WorkflowEventBase_EmptySchemaVersion_FailsValidation', () => {
    const result = WorkflowEventBase.safeParse({
      ...validBase,
      schemaVersion: '',
    });
    expect(result.success).toBe(false);
  });
});

describe('TaskFailedData max-length constraints', () => {
  it('TaskFailedData_MaxError_PassesValidation', () => {
    const data = { taskId: 'task-1', error: 'a'.repeat(500) };
    expect(() => TaskFailedData.parse(data)).not.toThrow();
  });

  it('TaskFailedData_OversizedError_FailsValidation', () => {
    const data = { taskId: 'task-1', error: 'a'.repeat(501) };
    expect(() => TaskFailedData.parse(data)).toThrow();
  });
});

describe('EvalCaseCompletedData max-length constraints', () => {
  it('EvalCaseCompletedData_MaxAssertions_PassesValidation', () => {
    const assertions = Array.from({ length: 50 }, (_, i) => ({
      name: `assertion-${i}`, type: 'equality', passed: true, score: 1, reason: 'ok'
    }));
    const data = {
      runId: '11111111-1111-4111-8111-111111111111',
      caseId: 'case-1', suiteId: 'suite-1',
      passed: true, score: 1, assertions, duration: 100
    };
    expect(() => EvalCaseCompletedData.parse(data)).not.toThrow();
  });

  it('EvalCaseCompletedData_OversizedAssertions_FailsValidation', () => {
    const assertions = Array.from({ length: 51 }, (_, i) => ({
      name: `assertion-${i}`, type: 'equality', passed: true, score: 1, reason: 'ok'
    }));
    const data = {
      runId: '11111111-1111-4111-8111-111111111111',
      caseId: 'case-1', suiteId: 'suite-1',
      passed: true, score: 1, assertions, duration: 100
    };
    expect(() => EvalCaseCompletedData.parse(data)).toThrow();
  });
});

describe('registerEventType', () => {
  /** This hook removes the custom types that these tests register. */
  afterEach(() => {
    try { unregisterEventType('deploy.started'); } catch {}
    try { unregisterEventType('deploy.finished'); } catch {}
    try { unregisterEventType('custom.hello'); } catch {}
    try { unregisterEventType('deploy.rollback_started'); } catch {}
  });

  it('RegisterEventType_CustomType_AddsToValidEventTypes', () => {
    registerEventType('deploy.started', { source: 'model' });

    const valid = getValidEventTypes();
    expect(valid).toContain('deploy.started');
  });

  it('RegisterEventType_BuiltInType_ThrowsCollisionError', () => {
    expect(() =>
      registerEventType('workflow.started', { source: 'auto' }),
    ).toThrow(/built-in/i);
  });

  it('RegisterEventType_DuplicateCustomType_Throws', () => {
    registerEventType('deploy.started', { source: 'model' });

    expect(() =>
      registerEventType('deploy.started', { source: 'hook' }),
    ).toThrow(/already registered/i);
  });

  /** One name grammar decides all three rejections, and each error names the clause that the name broke. */
  it('RegisterEventType_InvalidNameFormat_Throws', () => {
    expect(() =>
      registerEventType('nodot', { source: 'model' }),
    ).toThrow(/MISSING_SEPARATOR/);

    expect(() =>
      registerEventType('Deploy.Started', { source: 'model' }),
    ).toThrow(/NON_LOWERCASE_ALPHA/);

    expect(() =>
      registerEventType('', { source: 'model' }),
    ).toThrow(/MISSING_SEPARATOR/);
  });

  /**
   * The retired name pattern accepts this name, and the registration seam refuses it.
   * The error must carry the migration note, because the name was legal under that pattern.
   */
  it('RegisterEventType_NameTheRetiredPatternAdmitted_ThrowsNamingTheMigration', () => {
    const retiredPattern = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
    const name = 'my-app.started2';
    expect(retiredPattern.test(name)).toBe(true);

    expect(() => registerEventType(name, { source: 'auto' })).toThrow(MalformedEventNameError);
    expect(() => registerEventType(name, { source: 'auto' })).toThrow(EVENT_NAME_MIGRATION_NOTE);
    expect(getValidEventTypes()).not.toContain(name);
  });

  /**
   * The retired name pattern has no `_`, so it refuses this name, and the registration seam accepts it.
   * `WorkflowEventBase` refuses an unregistered type, so the parse proves that the type is usable.
   */
  it('RegisterEventType_SnakeCaseNameTheRetiredPatternRefused_NowRegisters', () => {
    const retiredPattern = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
    const name = 'deploy.rollback_started';
    expect(retiredPattern.test(name)).toBe(false);

    registerEventType(name, { source: 'auto' });
    expect(getValidEventTypes()).toContain(name);
    expect(() =>
      WorkflowEventBase.parse({ streamId: 'feat-x', sequence: 1, type: name }),
    ).not.toThrow();
  });

  it('RegisterEventType_WithSchema_RegistersInDataSchemas', () => {
    const schema = z.object({ url: z.string() });
    registerEventType('deploy.started', { source: 'hook', schema });

    expect(EVENT_DATA_SCHEMAS['deploy.started']).toBe(schema);
  });

  it('RegisterEventType_WithSource_RegistersInEmissionRegistry', () => {
    registerEventType('deploy.started', { source: 'hook' });

    expect(EVENT_EMISSION_REGISTRY['deploy.started']).toBe('hook');
  });
});

describe('unregisterEventType', () => {
  afterEach(() => {
    try { unregisterEventType('deploy.started'); } catch {}
  });

  it('UnregisterEventType_CustomType_RemovesIt', () => {
    registerEventType('deploy.started', { source: 'model' });
    expect(getValidEventTypes()).toContain('deploy.started');

    unregisterEventType('deploy.started');
    expect(getValidEventTypes()).not.toContain('deploy.started');
  });

  it('UnregisterEventType_BuiltInType_Throws', () => {
    expect(() =>
      unregisterEventType('workflow.started'),
    ).toThrow(/built-in/i);
  });
});

describe('getValidEventTypes', () => {
  afterEach(() => {
    try { unregisterEventType('custom.hello'); } catch {}
  });

  it('GetValidEventTypes_ReturnsBuiltInPlusCustom', () => {
    const beforeCount = getValidEventTypes().length;

    registerEventType('custom.hello', { source: 'model' });

    const after = getValidEventTypes();
    expect(after.length).toBe(beforeCount + 1);
    expect(after).toContain('custom.hello');

    for (const builtIn of EventTypes) {
      expect(after).toContain(builtIn);
    }
  });
});

describe('isBuiltInEventType', () => {
  it('IsBuiltInEventType_BuiltInType_ReturnsTrue', () => {
    expect(isBuiltInEventType('workflow.started')).toBe(true);
    expect(isBuiltInEventType('task.completed')).toBe(true);
  });

  it('IsBuiltInEventType_CustomType_ReturnsFalse', () => {
    expect(isBuiltInEventType('deploy.started')).toBe(false);
  });
});

describe('serializeEventCatalog', () => {
  it('SerializeEventCatalog_ReturnsAllBuiltInEventTypes', () => {
    const catalog = serializeEventCatalog();
    for (const eventType of EventTypes) {
      expect(catalog.types).toHaveProperty(eventType);
    }
  });

  it('SerializeEventCatalog_IncludesEmissionSource', () => {
    const catalog = serializeEventCatalog();
    expect(catalog.types['workflow.started'].source).toBe('auto');
    expect(catalog.types['team.spawned']).toBeUndefined();
  });

  it('SerializeEventCatalog_GroupsBySource', () => {
    const catalog = serializeEventCatalog();
    expect(catalog.bySource.auto).toContain('workflow.started');
    expect(catalog.bySource.retired).toEqual([]);
  });

  it('SerializeEventCatalog_IncludesBuiltInFlag', () => {
    const catalog = serializeEventCatalog();
    expect(catalog.types['workflow.started'].isBuiltIn).toBe(true);
    expect(catalog.types['task.completed'].isBuiltIn).toBe(true);
    expect(catalog.types['task.failed'].isBuiltIn).toBe(true);
  });

  it('SerializeEventCatalog_IncludesHasSchemaFlag', () => {
    const catalog = serializeEventCatalog();
    expect(catalog.types['task.completed'].hasSchema).toBe(true);
    expect(catalog.types['state.patched'].hasSchema).toBe(false);
  });

  it('SerializeEventCatalog_TotalCount_MatchesTypeCount', () => {
    const catalog = serializeEventCatalog();
    expect(catalog.totalCount).toBe(Object.keys(catalog.types).length);
  });
});

describe('TaskCompletedData acceptanceTestRef', () => {
  it('TaskCompletedData_WithAcceptanceTestRef_ParsesSuccessfully', () => {
    const result = TaskCompletedData.safeParse({
      taskId: 'T-001',
      acceptanceTestRef: 'T-000',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.acceptanceTestRef).toBe('T-000');
    }
  });

  it('TaskCompletedData_WithoutAcceptanceTestRef_StillParses', () => {
    const result = TaskCompletedData.safeParse({
      taskId: 'T-001',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.acceptanceTestRef).toBeUndefined();
    }
  });
});

describe('diagnostic.executed event', () => {
  it('EventSchema_DiagnosticExecuted_ParsesSuccessfully', () => {
    expect(EventTypes).toContain('diagnostic.executed');

    const schema = EVENT_DATA_SCHEMAS['diagnostic.executed' as typeof EventTypes[number]];
    expect(schema).toBeDefined();

    const valid = {
      summary: { passed: 3, warnings: 1, failed: 0, skipped: 1 },
      checkCount: 5,
      failedCheckNames: [],
      durationMs: 42,
    };

    const result = schema!.safeParse(valid);
    expect(result.success, JSON.stringify(result)).toBe(true);
  });

  it('EventSchema_DiagnosticExecuted_MissingSummary_ThrowsValidationError', () => {
    const schema = EVENT_DATA_SCHEMAS['diagnostic.executed' as typeof EventTypes[number]];
    expect(schema).toBeDefined();

    const invalid = {
      checkCount: 5,
      failedCheckNames: [],
      durationMs: 42,
    };

    const result = schema!.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});

/**
 * The command resolver emits `command.resolved` for audit.
 * The union discriminates on `source`: only `unresolved` carries `command: null`, with a remediation.
 */
describe('CommandResolvedEventSchema', () => {
  it('CommandResolved_Registered_InEventTypesAndRegistry', () => {
    expect(EventTypes).toContain('command.resolved');
    expect(EVENT_EMISSION_REGISTRY['command.resolved']).toBe('auto');
    const schema = EVENT_DATA_SCHEMAS['command.resolved' as typeof EventTypes[number]];
    expect(schema).toBeDefined();
  });

  it('commandResolved_AllFieldsValid_AcceptsConfigSource', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: 'pytest',
      source: 'config',
      repoRoot: '/x',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.field).toBe('test');
      expect(result.data.command).toBe('pytest');
      expect(result.data.source).toBe('config');
      expect(result.data.repoRoot).toBe('/x');
    }
  });

  it('commandResolved_DetectionSource_Validates', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'typecheck',
      command: 'tsc --noEmit',
      source: 'detection',
      repoRoot: '/x',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('detection');
    }
  });

  it('commandResolved_ToolchainConfigSource_Validates', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: 'zig build test',
      source: 'toolchain-config',
      repoRoot: '/x',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('toolchain-config');
    }
  });

  it('commandResolved_TaskRunnerSource_Validates', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: 'task test',
      source: 'task-runner',
      repoRoot: '/x',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('task-runner');
    }
  });

  it('commandResolved_OverrideSource_Validates', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'install',
      command: 'npm ci',
      source: 'override',
      repoRoot: '/x',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('override');
    }
  });

  it('commandResolved_UnresolvedWithNullCommandAndRemediation_Validates', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: null,
      source: 'unresolved',
      repoRoot: '/x',
      remediation: 'set commands.test in .remit.yml',
    });
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) {
      expect(result.data.command).toBeNull();
      expect(result.data.source).toBe('unresolved');
      expect(result.data.remediation).toBe('set commands.test in .remit.yml');
    }
  });

  it('commandResolved_UnknownSource_Rejected', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: 'pytest',
      source: 'magic',
      repoRoot: '/x',
    });
    expect(result.success).toBe(false);
  });

  /** `field` is a closed enum of `test`, `typecheck` and `install`. */
  it('commandResolved_UnknownField_Rejected', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'lint',
      command: 'eslint .',
      source: 'config',
      repoRoot: '/x',
    });
    expect(result.success).toBe(false);
  });

  /** A resolver with no command emits `command: null` with `source: 'unresolved'`, not an empty string. */
  it('commandResolved_EmptyCommand_Rejected', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: '',
      source: 'config',
      repoRoot: '/x',
    });
    expect(result.success).toBe(false);
  });

  it('commandResolved_MissingRepoRoot_Rejected', () => {
    const result = CommandResolvedEventSchema.safeParse({
      field: 'test',
      command: 'pytest',
      source: 'config',
    });
    expect(result.success).toBe(false);
  });
});

/**
 * Orchestrators read the `task.assigned` shape from the published JSON schema.
 * That schema must list `branch` and must not mark it required.
 */
describe('TaskAssignedData hint catalog', () => {
  it('eventEmissionCatalog_TaskAssigned_OptionalBranchField', () => {
    const withBranch = TaskAssignedData.safeParse({
      taskId: 'T-001',
      title: 'Wire setup_worktree branch resolution',
      branch: 'feature/v290/T-001-branch-resolution',
    });
    expect(withBranch.success).toBe(true);

    const withoutBranch = TaskAssignedData.safeParse({
      taskId: 'T-002',
      title: 'No branch yet',
    });
    expect(withoutBranch.success).toBe(true);

    const json = zodToJsonSchema(TaskAssignedData) as {
      properties?: Record<string, unknown>;
      required?: string[];
    };
    expect(json.properties).toBeDefined();
    expect(json.properties).toHaveProperty('branch');
    const required = json.required ?? [];
    expect(required).not.toContain('branch');
  });
});

/**
 * `export` writes a zip bundle outside `.remit/`, which is a non-idempotent external effect.
 * `export.requested` records the resolved path before the write.
 * `export.executed` records the content hash after the write.
 * The composite handler appends both, so each one is `auto`.
 * The tests read the schemas from `EVENT_DATA_SCHEMAS`.
 * As a result, an unregistered type fails an assertion and not an import.
 */
describe('Export event contract (DR-6, lifecycle-verbs task 012)', () => {
  const requestedSchema = () => EVENT_DATA_SCHEMAS['export.requested'];
  const executedSchema = () => EVENT_DATA_SCHEMAS['export.executed'];

  const validRequested = () => ({
    featureId: 'feat-export-1',
    outputPath: '/repo/feat-export-1-export.zip',
    idempotencyKey: 'feat-export-1:export:/repo/feat-export-1-export.zip',
  });

  const validExecuted = () => ({
    featureId: 'feat-export-1',
    outputPath: '/repo/feat-export-1-export.zip',
    contentHash: 'sha256:'.concat('a'.repeat(64)),
    eventCount: 42,
    idempotencyKey: 'feat-export-1:export:/repo/feat-export-1-export.zip',
  });

  it('ExportEventSchemas_RequestedExecutedPair_RegisteredWithEmissionSource', () => {
    expect(EventTypes).toContain('export.requested');
    expect(EventTypes).toContain('export.executed');

    expect(EVENT_EMISSION_REGISTRY['export.requested']).toBe('auto');
    expect(EVENT_EMISSION_REGISTRY['export.executed']).toBe('auto');

    expect(requestedSchema()).toBeDefined();
    expect(executedSchema()).toBeDefined();

    const catalog = serializeEventCatalog();
    expect(catalog.bySource.auto).toContain('export.requested');
    expect(catalog.bySource.auto).toContain('export.executed');
    expect(catalog.types['export.requested']).toEqual({ source: 'auto', isBuiltIn: true, hasSchema: true });
    expect(catalog.types['export.executed']).toEqual({ source: 'auto', isBuiltIn: true, hasSchema: true });
  });

  /**
   * `outputPath` is required, so the timeline shows the destination after a crash during the write.
   * An empty `idempotencyKey` must fail, because an empty key merges unrelated exports into one.
   */
  it('ExportRequested_CarriesResolvedPathIntent', () => {
    const schema = requestedSchema();
    expect(schema).toBeDefined();

    expect(schema!.safeParse(validRequested()).success).toBe(true);

    const parsed = schema!.parse(validRequested()) as { outputPath: string };
    expect(parsed.outputPath).toBe('/repo/feat-export-1-export.zip');

    expect(schema!.safeParse({ featureId: 'f', idempotencyKey: 'k' }).success).toBe(false);
    expect(schema!.safeParse({ ...validRequested(), outputPath: '' }).success).toBe(false);
    expect(schema!.safeParse({ ...validRequested(), outputPath: 123 }).success).toBe(false);
    expect(schema!.safeParse({ outputPath: '/x.zip', idempotencyKey: 'k' }).success).toBe(false);
    expect(schema!.safeParse({ featureId: 'f', outputPath: '/x.zip' }).success).toBe(false);
    expect(schema!.safeParse({ ...validRequested(), idempotencyKey: '' }).success).toBe(false);
  });

  /** Each payload goes through JSON before the parse, as a stored event does. */
  it('ExportEventSchemas_Serialization_ValidPayloadsValidate_MalformedReject', () => {
    const requested = requestedSchema();
    const executed = executedSchema();
    expect(requested).toBeDefined();
    expect(executed).toBeDefined();

    const validCases: Array<{ label: string; schema: z.ZodSchema; payload: Record<string, unknown> }> = [
      { label: 'export.requested (minimal)', schema: requested!, payload: validRequested() },
      { label: 'export.executed (minimal)', schema: executed!, payload: validExecuted() },
      {
        label: 'export.executed (with tolerated missingArtifacts)',
        schema: executed!,
        payload: { ...validExecuted(), missingArtifacts: ['artifacts/plan.md', 'storage/artifacts/review.json'] },
      },
      {
        label: 'export.executed (empty missingArtifacts — nothing missing)',
        schema: executed!,
        payload: { ...validExecuted(), missingArtifacts: [] },
      },
    ];
    for (const c of validCases) {
      const roundTripped = JSON.parse(JSON.stringify(c.payload));
      expect(c.schema.safeParse(roundTripped).success, c.label).toBe(true);
    }

    const malformedCases: Array<{ label: string; schema: z.ZodSchema; payload: Record<string, unknown> }> = [
      { label: 'requested: missing outputPath', schema: requested!, payload: { featureId: 'f', idempotencyKey: 'k' } },
      { label: 'requested: empty idempotencyKey', schema: requested!, payload: { ...validRequested(), idempotencyKey: '' } },
      { label: 'executed: missing contentHash', schema: executed!, payload: (() => { const p = validExecuted() as Record<string, unknown>; delete p.contentHash; return p; })() },
      { label: 'executed: empty contentHash', schema: executed!, payload: { ...validExecuted(), contentHash: '' } },
      { label: 'executed: fractional eventCount', schema: executed!, payload: { ...validExecuted(), eventCount: 4.5 } },
      { label: 'executed: negative eventCount', schema: executed!, payload: { ...validExecuted(), eventCount: -1 } },
      { label: 'executed: missingArtifacts wrong element type', schema: executed!, payload: { ...validExecuted(), missingArtifacts: [123] } },
    ];
    for (const c of malformedCases) {
      const roundTripped = JSON.parse(JSON.stringify(c.payload));
      expect(c.schema.safeParse(roundTripped).success, c.label).toBe(false);
    }
  });
});

/** An `execution.settled` row with the given outcome and the fields that each build wrote. */
function settledRow(outcome: string): Record<string, unknown> {
  return {
    operationId: 'settle:op-1',
    workflowId: 'wf-1',
    capsuleVersion: 3,
    batchId: 'batch-0001',
    definitionVersion: 'b'.repeat(64),
    outcome,
    acceptedTasks: ['task-verify'],
    findingCounts: [],
    adjudicated: { claims: 1, requiredResults: 1, fields: 1, evidence: 0, deviations: 0, verification: 1 },
    requestDigest: `sha256:${'a'.repeat(64)}`,
    bundleRefs: [
      {
        artifactId: 'run-bundle:settlement-adjudication:batch-0001:3',
        digest: { algorithm: 'sha256', value: 'c'.repeat(64) },
      },
    ],
  };
}

/**
 * The outcome of the `execution.settled` row is a closed enum. Its names only grow, so a row that
 * an earlier build stored still parses.
 */
describe('ExecutionSettledData outcome', () => {
  /** The three names of the earlier builds. A stored row goes through JSON before the parse. */
  it.each(['settled', 'rejected', 'deviation-pending'])(
    'ExecutionSettledData_AStoredRowWithTheOutcome_%s_StillParses',
    (outcome) => {
      const stored: unknown = JSON.parse(JSON.stringify(settledRow(outcome)));
      const parsed = ExecutionSettledData.safeParse(stored);
      expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
      expect(parsed.data?.outcome).toBe(outcome);
    },
  );

  /** The three names that this build adds. */
  it.each(['recompile-required', 'corrective-capsule', 'accepted-with-rationale'])(
    'ExecutionSettledData_ARowWithTheAddedOutcome_%s_Parses',
    (outcome) => {
      const parsed = ExecutionSettledData.safeParse(settledRow(outcome));
      expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
      expect(parsed.data?.outcome).toBe(outcome);
    },
  );

  /** The enum of the row is the one outcome list, and a name outside the list is refused. */
  it('ExecutionSettledData_ItsOutcomeEnum_IsTheSharedOutcomeListAndRefusesAnUnknownName', () => {
    expect(SETTLEMENT_OUTCOMES).toHaveLength(6);
    for (const outcome of SETTLEMENT_OUTCOMES) {
      expect(ExecutionSettledData.safeParse(settledRow(outcome)).success, outcome).toBe(true);
    }
    expect(ExecutionSettledData.safeParse(settledRow('mostly-fine')).success).toBe(false);
    expect(ExecutionSettledData.safeParse(settledRow('accepted')).success).toBe(false);
  });
});

/**
 * The `execution.settled` row names the unresolved tasks of a batch in an optional field.
 * The schema of the row is strict, so the field must be optional for a stored row to parse.
 */
describe('ExecutionSettledData unresolved tasks', () => {
  /** A row that an earlier build stored has no such field. It goes through JSON before the parse. */
  it('ExecutionSettledData_AStoredRowWithoutUnresolvedTasks_StillParses', () => {
    const stored: unknown = JSON.parse(JSON.stringify(settledRow('rejected')));
    expect(stored).not.toHaveProperty('unresolvedTasks');
    const parsed = ExecutionSettledData.safeParse(stored);
    expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
    expect(parsed.data).not.toHaveProperty('unresolvedTasks');
  });

  /** The row keeps each entry as the task and the cause, in the order that the handler wrote. */
  it('ExecutionSettledData_ARowWithUnresolvedTasks_ParsesAndKeepsEachEntry', () => {
    const unresolvedTasks = [
      { taskId: 'task-compile', cause: 'verification-failed' },
      { taskId: 'task-verify', cause: 'verification-failed' },
    ];
    const stored: unknown = JSON.parse(JSON.stringify({ ...settledRow('corrective-capsule'), unresolvedTasks }));
    const parsed = ExecutionSettledData.safeParse(stored);
    expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
    expect(parsed.data?.unresolvedTasks).toEqual(unresolvedTasks);
  });

  /**
   * The row holds the task and the cause alone. The halted leaf and the operation id stay on the
   * receipt, so an entry that carries one is refused. A list is absent, and never empty.
   */
  it.each([
    ['an entry with a field of the receipt', [{ taskId: 'task-verify', cause: 'verification-failed', failedLeaf: 'task_complete' }]],
    ['an entry with no cause', [{ taskId: 'task-verify' }]],
    ['an entry with an empty task id', [{ taskId: '', cause: 'verification-failed' }]],
    ['an empty list', []],
    ['a list of task ids', ['task-verify']],
  ] satisfies [string, unknown[]][])('ExecutionSettledData_UnresolvedTasksWith_%s_AreRefused', (_name, unresolvedTasks) => {
    const row = { ...settledRow('corrective-capsule'), unresolvedTasks };
    expect(ExecutionSettledData.safeParse(row).success).toBe(false);
    expect(ExecutionSettledData.safeParse(settledRow('corrective-capsule')).success).toBe(true);
  });
});

/**
 * The `execution.settled` row names the delegated choices of the accepted tasks in an optional field.
 * The schema of the row is strict, so the field must be optional for a stored row to parse.
 */
describe('ExecutionSettledData recorded rationales', () => {
  /** A row that an earlier build stored has no such field. It goes through JSON before the parse. */
  it('ExecutionSettledData_AStoredRowWithoutRationales_StillParses', () => {
    for (const outcome of ['settled', 'rejected', 'deviation-pending']) {
      const stored: unknown = JSON.parse(JSON.stringify(settledRow(outcome)));
      expect(stored).not.toHaveProperty('rationales');
      const parsed = ExecutionSettledData.safeParse(stored);
      expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
      expect(parsed.data).not.toHaveProperty('rationales');
    }
  });

  /**
   * The row keeps each entry as the task and the id of the delegated decision, in the order that the handler wrote.
   * A batch that needs a correction can also carry the list, beside its unresolved tasks.
   */
  it('ExecutionSettledData_ARowWithRationales_ParsesAndKeepsEachEntry', () => {
    const rationales = [
      { taskId: 'task-compile', delegatedDecision: 'execution-order' },
      { taskId: 'task-verify', delegatedDecision: 'implementation-approach' },
    ];
    const stored: unknown = JSON.parse(JSON.stringify({ ...settledRow('accepted-with-rationale'), rationales }));
    const parsed = ExecutionSettledData.safeParse(stored);
    expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
    expect(parsed.data?.rationales).toEqual(rationales);

    const corrective = ExecutionSettledData.safeParse({
      ...settledRow('corrective-capsule'),
      unresolvedTasks: [{ taskId: 'task-compile', cause: 'verification-failed' }],
      rationales: [rationales[1]],
    });
    expect(corrective.success, JSON.stringify(corrective.error?.issues ?? [])).toBe(true);
  });

  /**
   * The row holds the task and the decision id alone. The statement of a choice stays in the
   * bundle, so an entry that carries one is refused. A list is absent, and never empty.
   */
  it.each([
    ['an entry with the statement of the choice', [{ taskId: 'task-verify', delegatedDecision: 'execution-order', statement: 's' }]],
    ['an entry with no decision id', [{ taskId: 'task-verify' }]],
    ['an entry with no task id', [{ delegatedDecision: 'execution-order' }]],
    ['an entry with an empty decision id', [{ taskId: 'task-verify', delegatedDecision: '' }]],
    ['an empty list', []],
    ['a list of decision ids', ['execution-order']],
  ] satisfies [string, unknown[]][])('ExecutionSettledData_RationalesWith_%s_AreRefused', (_name, rationales) => {
    const row = { ...settledRow('accepted-with-rationale'), rationales };
    expect(ExecutionSettledData.safeParse(row).success).toBe(false);
    expect(ExecutionSettledData.safeParse(settledRow('accepted-with-rationale')).success).toBe(true);
  });
});
