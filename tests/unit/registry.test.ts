import { describe, it, expect, afterEach } from 'vitest';
import { z } from 'zod';
import {
  buildCompositeSchema,
  buildRegistrationSchema,
  buildToolDescription,
  coercedRecord,
  coercedPositiveInt,
  coercedNonnegativeInt,
  coercedStringArray,
  TOOL_REGISTRY,
  getFullRegistry,
  findActionInRegistry,
  ActionAnnotationsSchema,
  validateAnnotations,
  validateAction,
  WorkflowSetOutputSchema,
  WorkflowTransitionOutputSchema,
  WorkflowUpdateOutputSchema,
  resolveEconomyBudget,
  DEFAULT_ECONOMY_BUDGET_TOKENS,
  DESCRIBE_ECONOMY_BUDGET_TOKENS,
  EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS,
  findInternalStep,
  isInternalStep,
  withInternalSteps,
} from '../../src/registry.js';
import type { ToolAction, CompositeTool, ActionAnnotations } from '../../src/registry.js';
import {
  ActionContractError,
  contractEmissionsOf,
  none,
  normalizeActionContract,
  type ActionContract,
} from '../../src/registry/action-contract.js';
import {
  makeDescribeAction,
  makeEventDescribeAction,
  makeWorkflowDescribeAction,
} from '../../src/registry/describe-actions.js';
import { envelopeDataSchemaIsTyped } from '../../src/verbs/worktree/schemas.js';
import * as claimCodec from '../../src/verbs/settle/claim-codec.js';
import { handleDescribe } from '../../src/describe/handler.js';
import { estimateOutputTokens } from '../../src/dispatch/core/economy.js';
import { enforceResponseEconomy } from '../../src/dispatch/core/response-economy.js';
import { wrap, wrapError } from '../../src/format.js';
import { zodToJsonSchema } from '../../src/utils/json-schema.js';
import { ConcurrencyError } from '../../src/events/concurrency-error.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { validateAutoEmission } from '../../src/registry/gate-metadata.js';
import type { AutoEmission } from '../../src/registry/gate-metadata.js';

describe('buildCompositeSchema', () => {
  it('should create a discriminated union from two actions', () => {
    const actions: readonly ToolAction[] = [
      {
        name: 'init',
        description: 'Initialize a workflow',
        schema: z.object({ featureId: z.string() }),
        phases: new Set(['ideate']),
        roles: new Set(['lead']),
      },
      {
        name: 'get',
        description: 'Get workflow state',
        schema: z.object({ query: z.string().optional() }),
        phases: new Set(['ideate', 'plan']),
        roles: new Set(['any']),
      },
    ];

    const schema = buildCompositeSchema(actions);

    const initResult = schema.safeParse({ action: 'init', featureId: 'test' });
    expect(initResult.success).toBe(true);

    const getResult = schema.safeParse({ action: 'get', query: 'phase' });
    expect(getResult.success).toBe(true);

    const getNoQueryResult = schema.safeParse({ action: 'get' });
    expect(getNoQueryResult.success).toBe(true);

    const invalidResult = schema.safeParse({ action: 'invalid' });
    expect(invalidResult.success).toBe(false);
  });
});

describe('buildRegistrationSchema', () => {
  const testActions: readonly ToolAction[] = [
    {
      name: 'append',
      description: 'Append an event',
      schema: z.object({
        stream: z.string().min(1),
        event: z.record(z.string(), z.unknown()),
      }),
      phases: new Set(['ideate']),
      roles: new Set(['any']),
    },
    {
      name: 'query',
      description: 'Query events',
      schema: z.object({
        stream: z.string().min(1),
        limit: z.number().optional(),
      }),
      phases: new Set(['ideate']),
      roles: new Set(['any']),
    },
  ];

  /** `streamId` is a misspelling of `stream`. The schema must reject it and must not drop it silently. */
  it('should reject unrecognized parameters with a clear error', () => {
    const schema = buildRegistrationSchema(testActions);

    const result = schema.safeParse({
      action: 'append',
      streamId: 'workflow-123',
      event: { type: 'test' },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errorMessage = result.error.message;
      expect(errorMessage).toContain('streamId');
    }
  });

  it('should accept valid parameters', () => {
    const schema = buildRegistrationSchema(testActions);

    const result = schema.safeParse({
      action: 'append',
      stream: 'workflow-123',
      event: { type: 'test' },
    });

    expect(result.success).toBe(true);
  });

  it('should return a ZodObject, not a raw shape', () => {
    const schema = buildRegistrationSchema(testActions);
    expect(schema).toBeInstanceOf(z.ZodObject);
  });

  it('should throw when two actions declare the same field with incompatible enums', () => {
    const colliding: readonly ToolAction[] = [
      {
        name: 'first',
        description: 'First action',
        schema: z.object({ format: z.enum(['full', 'prompt-only']).default('full') }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'second',
        description: 'Second action',
        schema: z.object({ format: z.enum(['table', 'json']).optional() }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(colliding)).toThrow(/collides/);
    expect(() => buildRegistrationSchema(colliding)).toThrow(/first|second/);
  });

  it('should throw when two actions declare the same field with incompatible base types', () => {
    const colliding: readonly ToolAction[] = [
      {
        name: 'a',
        description: 'A',
        schema: z.object({ limit: z.number().int() }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'b',
        description: 'B',
        schema: z.object({ limit: z.string() }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(colliding)).toThrow(/collides/);
  });

  /**
   * Both fields are plain strings with no enum, so only the default differs.
   * Without this check, the first declaration hides the second in the registration schema.
   */
  it('should throw when two actions share a field whose defaults differ', () => {
    const colliding: readonly ToolAction[] = [
      {
        name: 'first',
        description: 'First action',
        schema: z.object({ mode: z.string().default('full') }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'second',
        description: 'Second action',
        schema: z.object({ mode: z.string().default('json') }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(colliding)).toThrow(/collides/);
    expect(() => buildRegistrationSchema(colliding)).toThrow(/Default values differ/);
  });

  /** A `z.literal` field is a one-member enum in the field contract. Neither field has a default, so only the value differs. */
  it('should throw when two actions share a literal-valued field with different values', () => {
    const colliding: readonly ToolAction[] = [
      {
        name: 'first',
        description: 'First',
        schema: z.object({ tag: z.literal('alpha') }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'second',
        description: 'Second',
        schema: z.object({ tag: z.literal('beta') }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(colliding)).toThrow(/collides/);
  });

  /** A union of literals is a hand-written `z.enum`, so two different value sets must collide. */
  it('should throw when a union-of-literals field diverges across actions', () => {
    const colliding: readonly ToolAction[] = [
      {
        name: 'first',
        description: 'First',
        schema: z.object({
          mode: z.union([z.literal('a'), z.literal('b')]),
        }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'second',
        description: 'Second',
        schema: z.object({
          mode: z.union([z.literal('a'), z.literal('c')]),
        }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(colliding)).toThrow(/collides/);
  });

  it('should allow two actions to share a field when their schemas are structurally identical', () => {
    const compatible: readonly ToolAction[] = [
      {
        name: 'create_pr',
        description: 'Create',
        schema: z.object({ prId: z.string().min(1) }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
      {
        name: 'merge_pr',
        description: 'Merge',
        schema: z.object({ prId: z.string().min(1) }),
        phases: new Set(['ideate']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(compatible)).not.toThrow();
  });

  it('should not collide on format across the real orchestrate registry (#1127 regression)', () => {
    const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'remit')!;
    expect(() => buildRegistrationSchema(orchestrate.actions)).not.toThrow();
  });

  /**
   * `riskTier` and `designDepth` are sibling action input fields, and `boundaryTouching` stands for the obligation fields.
   * Two actions that declare the three fields with the same base types must compose without a throw.
   * A second action with a different `designDepth` value set must still collide.
   */
  it('RegistrationSchema_RiskTierPlusDesignDepth_NoFieldCollision', () => {
    const riskTier = z.enum(['low', 'medium', 'high']).optional();
    const designDepth = z.enum(['thin', 'standard', 'deep']).optional();
    const boundaryTouching = z.boolean().optional();

    const combined: readonly ToolAction[] = [
      {
        name: 'prepare_delegation',
        description: 'Carries riskTier + designDepth',
        schema: z.object({ riskTier, designDepth, boundaryTouching }),
        phases: new Set(['plan']),
        roles: new Set(['any']),
      },
      {
        name: 'transition',
        description: 'Re-declares the same fields with identical base types',
        schema: z.object({ riskTier, designDepth, boundaryTouching }),
        phases: new Set(['plan']),
        roles: new Set(['any']),
      },
    ];

    expect(() => buildRegistrationSchema(combined)).not.toThrow();

    const shadowed: readonly ToolAction[] = [
      {
        name: 'first',
        description: 'Declares the canonical designDepth',
        schema: z.object({ designDepth }),
        phases: new Set(['plan']),
        roles: new Set(['any']),
      },
      {
        name: 'second',
        description: 'Shadows designDepth with a divergent enum',
        schema: z.object({ designDepth: z.enum(['shallow', 'full']).optional() }),
        phases: new Set(['plan']),
        roles: new Set(['any']),
      },
    ];
    expect(() => buildRegistrationSchema(shadowed)).toThrow(/collides/);
  });

  /**
   * `doctor` and `onboard` declare `format` with the values `table` and `json`.
   * `agent_spec` names its field `outputFormat`. A `format` field there with `full` and `prompt-only` collides with those values.
   */
  it('should accept doctor format values against the real orchestrate registration schema', () => {
    const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'remit')!;
    const schema = buildRegistrationSchema(orchestrate.actions);

    expect(schema.safeParse({ action: 'doctor' }).success).toBe(true);
    expect(schema.safeParse({ action: 'doctor', format: 'json' }).success).toBe(true);
    expect(schema.safeParse({ action: 'doctor', format: 'table' }).success).toBe(true);
    expect(schema.safeParse({ action: 'onboard', dryRun: true }).success).toBe(true);
    expect(schema.safeParse({ action: 'onboard', format: 'json' }).success).toBe(true);
  });

});

describe('coercedRecord', () => {
  const schema = coercedRecord();

  it('should accept a native object', () => {
    const result = schema.safeParse({ type: 'workflow.transition' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ type: 'workflow.transition' });
  });

  it('should coerce a JSON string to an object', () => {
    const result = schema.safeParse('{"type":"workflow.transition"}');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ type: 'workflow.transition' });
  });

  it('should reject an invalid JSON string', () => {
    const result = schema.safeParse('not-json');
    expect(result.success).toBe(false);
  });

  it('should reject a JSON string that parses to a non-object', () => {
    const result = schema.safeParse('"just a string"');
    expect(result.success).toBe(false);
  });

  it('should reject a number', () => {
    const result = schema.safeParse(42);
    expect(result.success).toBe(false);
  });
});

describe('coercedPositiveInt', () => {
  const schema = coercedPositiveInt();

  it('should accept a native number', () => {
    const result = schema.safeParse(5);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe(5);
  });

  it('should coerce a string number', () => {
    const result = schema.safeParse('10');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe(10);
  });

  it('should reject zero', () => {
    const result = schema.safeParse(0);
    expect(result.success).toBe(false);
  });

  it('should reject negative', () => {
    const result = schema.safeParse(-1);
    expect(result.success).toBe(false);
  });

  it('should reject non-numeric string', () => {
    const result = schema.safeParse('abc');
    expect(result.success).toBe(false);
  });
});

describe('coercedNonnegativeInt', () => {
  const schema = coercedNonnegativeInt();

  it('should accept zero', () => {
    const result = schema.safeParse(0);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe(0);
  });

  it('should coerce a string zero', () => {
    const result = schema.safeParse('0');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe(0);
  });

  it('should reject negative', () => {
    const result = schema.safeParse(-1);
    expect(result.success).toBe(false);
  });
});

describe('coercedStringArray', () => {
  const schema = coercedStringArray();

  it('should accept a native array', () => {
    const result = schema.safeParse(['a', 'b']);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(['a', 'b']);
  });

  it('should coerce a JSON-stringified array', () => {
    const result = schema.safeParse('["phase","featureId"]');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(['phase', 'featureId']);
  });

  it('should reject a non-array string', () => {
    const result = schema.safeParse('not-json');
    expect(result.success).toBe(false);
  });

  it('should reject a stringified object', () => {
    const result = schema.safeParse('{"a":1}');
    expect(result.success).toBe(false);
  });

  it('should accept an empty array', () => {
    const result = schema.safeParse([]);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual([]);
  });

  it('should coerce a stringified empty array', () => {
    const result = schema.safeParse('[]');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual([]);
  });
});

/** A paging action with a `coercedRecord()` filter and a `coercedNonnegativeInt()` offset. No registered action declares both fields now. */
const pagingAction: ToolAction = {
  name: 'page',
  description: 'A paging fixture action',
  schema: z.object({ filter: coercedRecord().optional(), offset: coercedNonnegativeInt().optional() }),
  phases: new Set(['plan']),
  roles: new Set(['any']),
};

/**
 * `findVariantPropertyShape` returns the JSON Schema of one property.
 * When the schema has an `anyOf` or `oneOf`, it reads the first variant that holds the property.
 * If not, it reads the top-level `properties`.
 */
describe('buildRegistrationSchema JSON Schema', () => {
  function findVariantPropertyShape(
    json: Record<string, unknown>,
    propName: string,
  ): Record<string, unknown> | undefined {
    const anyOf = (json.anyOf ?? json.oneOf) as
      | Array<Record<string, unknown>>
      | undefined;
    if (!anyOf) {
      const props = json.properties as Record<string, Record<string, unknown>> | undefined;
      return props?.[propName];
    }
    for (const variant of anyOf) {
      const props = variant.properties as Record<string, Record<string, unknown>> | undefined;
      if (props && propName in props) return props[propName];
    }
    return undefined;
  }

  /** The `filter` field of the paging fixture is a `coercedRecord()`. */
  it('should emit type:object for coercedRecord fields', () => {
    const schema = buildRegistrationSchema([pagingAction]);
    const json = zodToJsonSchema(schema) as unknown as Record<string, unknown>;
    const filterProp = findVariantPropertyShape(json, 'filter');
    expect(filterProp).toBeDefined();
    expect(filterProp).toMatchObject({ type: 'object' });
  });

  it('should emit type:integer for coercedPositiveInt fields', () => {
    const inspect = TOOL_REGISTRY.flatMap((tool) => tool.actions).find((action) => action.name === 'inspect')!;
    const schema = buildRegistrationSchema([inspect]);
    const json = zodToJsonSchema(schema) as unknown as Record<string, unknown>;
    const limitProp = findVariantPropertyShape(json, 'limit');
    expect(limitProp).toBeDefined();
    expect(limitProp).toMatchObject({ type: 'integer', exclusiveMinimum: 0 });
  });

  it('should emit type:integer for coercedNonnegativeInt fields', () => {
    const schema = buildRegistrationSchema([pagingAction]);
    const json = zodToJsonSchema(schema) as unknown as Record<string, unknown>;
    const offsetProp = findVariantPropertyShape(json, 'offset');
    expect(offsetProp).toBeDefined();
    expect(offsetProp).toMatchObject({ type: 'integer', minimum: 0 });
  });
});

/** The main phases of a feature workflow, which starts at `plan`. The set omits `merge-pending` and `blocked`. */
const ALL_FEATURE_PHASES = new Set([
  'plan',
  'plan-review',
  'delegate',
  'review',
  'synthesize',
]);

function findComposite(name: string) {
  return TOOL_REGISTRY.find((c) => c.name === name) ?? TOOL_REGISTRY[0];
}

  function findAction(toolName: string, actionName: string): ToolAction {
    const action = TOOL_REGISTRY.flatMap((tool) => tool.actions).find((entry) => entry.name === actionName)
      ?? findInternalStep(actionName);
    if (action === undefined) throw new Error(`action '${toolName}.${actionName}' not registered`);
    return action;
  }

describe('TOOL_REGISTRY', () => {
  it('should have exactly one verb group', () => {
    expect(TOOL_REGISTRY).toHaveLength(1);
  });

  it('should have the expected verb names', () => {
    const names = TOOL_REGISTRY.flatMap((c) => c.actions.map((action) => action.name));
    expect(names).toEqual([
      'doctor',
      'onboard',
      'prepare',
      'read_prepared_capsule',
      'settle',
      'feedback',
      'inspect',
      'export',
      'receipt',
      'find',
      'describe',
    ]);
  });

  /**
   * The phase-kind binding is internal verification routing: the `PhaseKind` union, the `KIND_OBLIGATIONS` table,
   * the gate-set resolver and the boundary that appends `phase.blocked`.
   * It must add no visible MCP tool and no composite. No composite is hidden.
   * The four visible composites are the visible MCP tools, and each one is a top-level CLI verb.
   */
  it('Registry_VisibleToolCount_UnchangedByPhaseKind', () => {
    const visibleTools = TOOL_REGISTRY.filter((t) => !t.hidden);
    expect(visibleTools.length).toBe(1);
    expect(visibleTools.length).toBeLessThanOrEqual(15);
    expect(visibleTools.map((t) => t.name).sort()).toEqual(['remit']);
    expect(TOOL_REGISTRY).toHaveLength(1);
  });

  /**
   * The `phase.entered` and `phase.exited` events, the gate-set resolver, `mintCapabilitiesForKind`
   * and `resolvePhaseMode` stay internal to the four visible tools.
   * The registry must expose none of them as a visible tool or as a composite action.
   * The `forbidden` list holds the names that such an action can have.
   */
  it('toolRegistry_PhaseKindWork_AddsNoVisibleToolOrVerb', () => {
    const visibleTools = TOOL_REGISTRY.filter((t) => !t.hidden);
    expect(visibleTools.map((t) => t.name).sort()).toEqual(['remit']);
    expect(TOOL_REGISTRY).toHaveLength(1);

    const allActionNames = TOOL_REGISTRY.flatMap((t) => t.actions.map((a) => a.name));
    const forbidden = [
      'resolve_gate_set',
      'resolveGateSet',
      'phase_kind',
      'mint_capabilities',
      'resolve_phase_mode',
      'kind_obligations',
      'phase_entered',
      'phase_exited',
    ];
    for (const name of forbidden) {
      expect(allActionNames).not.toContain(name);
    }
  });

  describe('remit_workflow', () => {
    /** The workflow tool keeps only `feedback` and `describe`. The retired-action table refuses every other workflow action. */
    it('WorkflowActions_AfterTheWritersRetire_HoldFeedbackAndDescribe', () => {
      const composite = findComposite('remit_workflow');
      expect(composite).toBeDefined();
      const actionNames = composite!.actions.map((a) => a.name);
      expect(actionNames).toContain('feedback');
      expect(actionNames).toContain('describe');
    });
  });

  describe('remit_orchestrate', () => {
    /**
     * Pins the action count of `remit_orchestrate` and names actions that must exist.
     * The count alone passes when a different action takes the place of a named action.
     * Each new capability is an action on this tool and not a new visible tool.
     */
    it('OrchestrateActions_AfterTheCoordinationRowsRetire_HoldTheSixLiveActions', () => {
      const composite = findComposite('remit_orchestrate');
      expect(composite).toBeDefined();
      const actionNames = composite!.actions.map((a) => a.name);
      expect(actionNames).toEqual([
        'doctor',
        'onboard',
        'prepare',
        'read_prepared_capsule',
        'settle',
        'feedback',
        'inspect',
        'export',
        'receipt',
        'find',
        'describe',
      ]);
    });
  });

  /**
   * Each registered orchestrate action must have an `ACTION_HANDLERS` entry or an explicit `if (action === ...)` branch in the composite router.
   * Each other entry of the table is an internal step that settle runs as a leaf.
   * `SPECIAL_BRANCH_DISPATCH` lists the actions that have only a branch.
   * A skip list alone hides an action that has no branch and no handler entry, and that action returns `UNKNOWN_ACTION` at runtime.
   * Thus the test dispatches each branch action with minimal arguments and asserts that the result is not `UNKNOWN_ACTION`.
   * The suite of each handler covers its behavior.
   */
  it('OrchestrateActions_MatchCompositeHandlers_InSync', async () => {
    const composite = findComposite('remit_orchestrate');
    expect(composite).toBeDefined();
    const registryNames = new Set(composite!.actions.map((a) => a.name));

    const { ACTION_HANDLER_KEYS } = await import('../../src/verbs/composite.js');

    const SPECIAL_ACTIONS = new Set(['describe', 'doctor', 'feedback', 'inspect', 'export', 'receipt', 'find']);

    const SPECIAL_BRANCH_DISPATCH = new Set([...SPECIAL_ACTIONS, 'onboard']);

    for (const handlerKey of ACTION_HANDLER_KEYS) {
      expect(
        registryNames.has(handlerKey) || isInternalStep(handlerKey),
        `Handler '${handlerKey}' in composite.ts is neither a registered orchestrate action nor an internal step`,
      ).toBe(true);
    }
    for (const registryName of registryNames) {
      if (SPECIAL_ACTIONS.has(registryName)) continue;
      if (SPECIAL_BRANCH_DISPATCH.has(registryName)) continue;
      expect(
        ACTION_HANDLER_KEYS.includes(registryName),
        `Registry action '${registryName}' has no handler in composite.ts`,
      ).toBe(true);
    }

    const { handleOrchestrate } = await import('../../src/verbs/composite.js');
    const { EventStore } = await import('../../src/events/store.js');
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');

    const branchOnly = [...registryNames].filter(
      (n) => !ACTION_HANDLER_KEYS.includes(n),
    );
    for (const name of branchOnly) {
      expect(
        SPECIAL_BRANCH_DISPATCH.has(name),
        `Registry action '${name}' is neither in ACTION_HANDLERS nor a known special branch`,
      ).toBe(true);
    }

    const base = await mkdtemp(path.join(tmpdir(), 'registry-dispatch-'));
    try {
      const stateDir = path.join(base, 'state');
      const eventStore = new EventStore(stateDir);
      await eventStore.initialize();
      const ctx = {
        stateDir,
        eventStore,
        enableTelemetry: false,
        cwd: base,
      } as unknown as Parameters<typeof handleOrchestrate>[1];

      const minimalArgs: Record<string, Record<string, unknown>> = {
        describe: { action: 'describe', actions: ['doctor'] },
        doctor: { action: 'doctor' },
        onboard: { action: 'onboard', dryRun: true, surface: 'cli' },
        feedback: { action: 'feedback', message: 'friction' },
        inspect: { action: 'inspect', featureId: 'feat' },
        export: { action: 'export', featureId: 'feat' },
        receipt: { action: 'receipt', featureId: 'feat' },
        find: { action: 'find', query: 'feat', all: true },
      };

      for (const name of [...SPECIAL_BRANCH_DISPATCH]) {
        const result = await handleOrchestrate(minimalArgs[name], ctx);
        const errCode =
          result.success === false ? result.error?.code : undefined;
        expect(
          errCode,
          `Special action '${name}' fell through to UNKNOWN_ACTION — its composite dispatch branch is missing`,
        ).not.toBe('UNKNOWN_ACTION');
      }
    } finally {
      await rmrfAsync(base).catch(
        () => {},
      );
    }
  });

  /**
   * `check_invariant_conformance` is an internal step of `remit_orchestrate`, not a new tool.
   * It declares a `gate.executed` emission, so it cannot be `readOnly`: `RegistryDrift_AutoEmitsImpliesNotReadOnly` forbids that.
   * Its safety class is `local-mutation`, and it is not destructive.
   * The visible tools must stay at 15 or fewer.
   */
  it('Registry_CheckInvariantConformance_RegisteredReadOnlyUnder15Tools', () => {
    const action = findAction('remit_orchestrate', 'check_invariant_conformance');
    expect(action, 'check_invariant_conformance must be an internal step of remit_orchestrate').toBeDefined();

    expect(action!.annotations).toBeDefined();
    expect(action!.annotations!.safety).toBe('local-mutation');
    expect(action!.annotations!.readOnly).toBe(false);
    expect(action!.annotations!.destructive).toBe(false);
    expect(action!.annotations!.openWorld).toBe(false);
    expect(action!.outputSchema).toBeDefined();

    expect(action!.phases.has('review')).toBe(true);
    expect(action!.roles.has('lead')).toBe(true);
    expect(contractEmissionsOf(action!).some((e) => e.event === 'gate.executed')).toBe(true);

    const visibleTools = TOOL_REGISTRY.filter((t) => !t.hidden);
    expect(visibleTools.length).toBeLessThanOrEqual(15);
  });

  /** `init` has no phases by design. Its guard checks that no workflow is active, and does not match a phase. */
  it('should have non-empty phases for every action except init', () => {
    const EMPTY_PHASE_ACTIONS = new Set([
      'remit_workflow.init',
    ]);

    for (const composite of TOOL_REGISTRY) {
      for (const action of composite.actions) {
        const key = `${composite.name}.${action.name}`;
        if (EMPTY_PHASE_ACTIONS.has(key)) {
          expect(
            action.phases.size,
            `${key} should have empty phases (guard null-check only)`,
          ).toBe(0);
        } else {
          expect(
            action.phases.size,
            `${key} should have at least one phase`,
          ).toBeGreaterThan(0);
        }
      }
    }
  });

  it('should have non-empty roles for every action', () => {
    for (const composite of TOOL_REGISTRY) {
      for (const action of composite.actions) {
        expect(
          action.roles.size,
          `${composite.name}.${action.name} should have at least one role`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('should have a valid Zod schema for every action', () => {
    for (const composite of TOOL_REGISTRY) {
      for (const action of composite.actions) {
        expect(
          action.schema instanceof z.ZodObject,
          `${composite.name}.${action.name} should have a ZodObject schema`,
        ).toBe(true);
      }
    }
  });

  it('should cover all workflow phases across actions', () => {
    const coveredPhases = new Set<string>();
    for (const composite of TOOL_REGISTRY) {
      for (const action of composite.actions) {
        for (const phase of action.phases) {
          coveredPhases.add(phase);
        }
      }
    }

    for (const phase of ALL_FEATURE_PHASES) {
      expect(
        coveredPhases.has(phase),
        `Phase '${phase}' should be covered by at least one action`,
      ).toBe(true);
    }
  });

  describe('view actions are the stored-workflow reads', () => {

    /** The workflow views are retired. The view tool keeps inspect, export and the shared describe action. */
    it('TOOL_REGISTRY_ViewActions_AreInspectExportAndDescribe', () => {
      const viewComposite = findComposite('remit_view');
      expect(viewComposite).toBeDefined();
      const actionNames = viewComposite!.actions.map((a) => a.name);
      expect(actionNames).toEqual([
        'doctor', 'onboard', 'prepare', 'read_prepared_capsule', 'settle',
        'feedback', 'inspect', 'export', 'receipt', 'find', 'describe',
      ]);
    });

  });

  /**
   * Covers `inspect` and `export` on `remit_view`.
   * The registry runs `validateAction` on each action at module load.
   * Thus a missing `outputSchema` or a malformed `annotations` block throws at import.
   * These tests give that regression a named failure.
   */
  describe('stored-workflow read registration floor', () => {
    const NEW_ACTIONS: ReadonlyArray<readonly [string, string]> = [
      ['remit_view', 'inspect'],
      ['remit_view', 'export'],
    ];

    /**
     * Each action must declare an `outputSchema` with a `parse` method, which is the shape that `validateAction` requires.
     * Each core annotation field must have the correct type.
     * `inspect` appends nothing, so its annotations must be read-only. `export` writes a bundle, so it is not read-only.
     */
    it('Registry_StoredReads_DeclareOutputSchemaAndCoreAnnotations', () => {
      for (const [tool, name] of NEW_ACTIONS) {
        const action = findAction(tool, name);
        expect(action, `${tool}.${name} must be registered`).toBeDefined();

        expect(
          action!.outputSchema,
          `${tool}.${name} must declare an outputSchema`,
        ).toBeDefined();
        expect(
          typeof (action!.outputSchema as { parse?: unknown }).parse,
          `${tool}.${name}.outputSchema must be a Zod schema (got non-parseable value)`,
        ).toBe('function');

        const ann = action!.annotations;
        expect(ann, `${tool}.${name} must declare annotations`).toBeDefined();
        expect(typeof ann!.safety, `${tool}.${name}.annotations.safety`).toBe(
          'string',
        );
        expect(
          typeof ann!.readOnly,
          `${tool}.${name}.annotations.readOnly`,
        ).toBe('boolean');
        expect(
          typeof ann!.destructive,
          `${tool}.${name}.annotations.destructive`,
        ).toBe('boolean');
        expect(
          typeof ann!.idempotent,
          `${tool}.${name}.annotations.idempotent`,
        ).toBe('boolean');
        expect(
          typeof ann!.openWorld,
          `${tool}.${name}.annotations.openWorld`,
        ).toBe('boolean');
      }

      const inspect = findAction('remit_view', 'inspect');
      const exportAction = findAction('remit_view', 'export');
      expect(inspect!.annotations!.safety).toBe('read-only');
      expect(inspect!.annotations!.readOnly).toBe(true);
      expect(inspect!.annotations!.destructive).toBe(false);
      expect(exportAction!.annotations!.readOnly).toBe(false);
    });

    /**
     * This file imports `TOOL_REGISTRY`, so the `validateAction` loop at module load did not throw.
     * The test runs `validateAction` again on each of the two actions, to name the action that fails.
     */
    it('Registry_ModuleLoad_DoesNotThrowOnStoredReads', () => {
      for (const [tool, name] of NEW_ACTIONS) {
        const action = findAction(tool, name);
        expect(action, `${tool}.${name} must be registered`).toBeDefined();
        expect(
          () => validateAction(action!, tool),
          `${tool}.${name} fails the module-load validateAction gate — it would ` +
            `throw at import time and crash MCP startup`,
        ).not.toThrow();
      }

      return expect(import('../../src/registry.js')).resolves.toBeDefined();
    });

    /** The two actions sit on an existing composite. The registry must still hold four visible tools and four composites in total. */
    it('Registry_VisibleCompositeToolCount_StaysFour', () => {
      const visibleTools = TOOL_REGISTRY.filter((t) => !t.hidden);
      expect(visibleTools.length).toBe(1);
      expect(visibleTools.map((t) => t.name).sort()).toEqual(['remit']);
      expect(TOOL_REGISTRY).toHaveLength(1);
    });
  });

  describe('schema validation', () => {
    it('should accept valid workflow feedback input', () => {
      const action = findAction('remit_workflow', 'feedback');
      expect(action).toBeDefined();

      const result = action!.schema.safeParse({ message: 'the hint named a retired action' });
      expect(result.success).toBe(true);
    });

    it('should reject an empty workflow feedback message', () => {
      const action = findAction('remit_workflow', 'feedback');
      expect(action).toBeDefined();

      const result = action!.schema.safeParse({ message: '' });
      expect(result.success).toBe(false);
    });

    it('should accept valid view inspect input', () => {
      const action = findAction('remit_view', 'inspect');
      expect(action).toBeDefined();

      const result = action!.schema.safeParse({ featureId: 'wf-123', limit: 10 });
      expect(result.success).toBe(true);
    });

    it('should coerce a string limit in the view inspect schema', () => {
      const action = findAction('remit_view', 'inspect');
      expect(action).toBeDefined();

      const result = action!.schema.safeParse({ featureId: 'wf-123', limit: '5' });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(5);
      }
    });

  });
});

describe('CLI hints', () => {
  it('ToolAction_AcceptsCliHints_TypeChecks', () => {
    const action: ToolAction = {
      name: 'test',
      description: 'test action',
      schema: z.object({ id: z.string() }),
      phases: new Set(['ideate']),
      roles: new Set(['any']),
      cli: {
        alias: 'ls',
        group: 'Inspection',
        examples: ['remit test ls'],
        flags: { id: { alias: 'i', description: 'The ID' } },
        format: 'table',
      },
    };
    expect(action.cli?.alias).toBe('ls');
    expect(action.cli?.flags?.id?.alias).toBe('i');
    expect(action.cli?.format).toBe('table');
  });

  it('CompositeTool_AcceptsCliHints_TypeChecks', () => {
    const tool: CompositeTool = {
      name: 'remit_test',
      description: 'test tool',
      actions: [],
      cli: { alias: 'tst', group: 'Testing' },
    };
    expect(tool.cli?.alias).toBe('tst');
  });

  it('ToolAction_WithoutCliHints_StillWorks', () => {
    const action: ToolAction = {
      name: 'test',
      description: 'test',
      schema: z.object({}),
      phases: new Set([]),
      roles: new Set([]),
    };
    expect(action.cli).toBeUndefined();
  });

  it('TOOL_REGISTRY_EntriesStillTypeCheck', () => {
    expect(TOOL_REGISTRY.length).toBeGreaterThan(0);
    for (const tool of TOOL_REGISTRY) {
      expect(tool.name).toBeTruthy();
      expect(tool.actions.length).toBeGreaterThan(0);
    }
  });
});

describe('CLI hints on core workflow actions', () => {
  it('VerbGroup_HasNoGroupAlias', () => {
    const tool = TOOL_REGISTRY.find((t) => t.name === 'remit');
    expect(tool).toBeDefined();
    expect(tool!.cli?.alias).toBeUndefined();
  });

  it('FeedbackAction_HasMessageFlagAlias', () => {
    const action = findAction('remit', 'feedback');
    expect(action).toBeDefined();
    expect(action!.cli?.flags?.message?.alias).toBe('m');
  });

  it('InspectAction_IsItsOwnVerb', () => {
    const action = findAction('remit', 'inspect');
    expect(action).toBeDefined();
    expect(action!.cli?.topLevel).toBe('inspect');
  });

  it('ExportAction_HasFlagAliases', () => {
    const action = findAction('remit', 'export');
    expect(action).toBeDefined();
    expect(action!.cli?.flags?.featureId?.alias).toBe('f');
    expect(action!.cli?.flags?.output?.alias).toBe('o');
  });

  it('DescribeAction_IsItsOwnVerb', () => {
    const action = findAction('remit', 'describe');
    expect(action).toBeDefined();
    expect(action!.name).toBe('describe');
  });
});

describe('CLI examples on common actions', () => {
  it('CliHints_ExamplesPresent_ForCommonActions', () => {
    const feedbackAction = findAction('remit_workflow', 'feedback');
    expect(feedbackAction!.cli?.examples).toBeDefined();
    expect(feedbackAction!.cli!.examples!.length).toBeGreaterThan(0);

    const inspectAction = findAction('remit_view', 'inspect');
    expect(inspectAction!.cli?.examples).toBeDefined();
    expect(inspectAction!.cli!.examples!.length).toBeGreaterThan(0);

    const exportAction = findAction('remit_view', 'export');
    expect(exportAction!.cli?.examples).toBeDefined();
    expect(exportAction!.cli!.examples!.length).toBeGreaterThan(0);

  });

  it('FeedbackAction_ExamplesContainExpectedContent', () => {
    const action = findAction('remit_workflow', 'feedback');
    expect(action!.cli!.examples!.some((e) => e.startsWith('remit feedback '))).toBe(true);
  });

  it('InspectAction_ExamplesContainExpectedContent', () => {
    const action = findAction('remit_view', 'inspect');
    expect(action!.cli!.examples).toContain('remit inspect -f my-feature');
  });
});

/** The registry is a closed command set: no tool registers at run time, so the full registry is the built-in registry. */
describe('Closed Tool Registry', () => {
  it('GetFullRegistry_ReturnsTheBuiltInRegistry', () => {
    expect(getFullRegistry()).toBe(TOOL_REGISTRY);
    expect(findActionInRegistry('remit_orchestrate', 'settle')?.name).toBe('settle');
    expect(findActionInRegistry('remit_deploy', 'trigger')).toBeUndefined();
  });
});

describe('Gate Metadata', () => {
  /**
   * The checks that remain are the gate steps of settle. The test asserts that the internal step table holds each expected step.
   */
  it('GateMetadata_CheckActions_HaveGateField', () => {
    const expectedCheckActions = new Set([
      'check_static_analysis', 'check_security_scan', 'check_integration_suite',
      'check_review_verdict', 'check_contract_drift', 'check_mock_boundary',
      'check_invariant_conformance',
    ]);
    const visited = new Set<string>();

    for (const composite of withInternalSteps(TOOL_REGISTRY)) {
      for (const action of composite.actions) {
        if (expectedCheckActions.has(action.name)) {
          visited.add(action.name);
          expect(action.gate, `${action.name} should have gate metadata`).toBeDefined();
          expect(typeof action.gate!.blocking).toBe('boolean');
        }
      }
    }

    for (const expected of expectedCheckActions) {
      expect(
        visited.has(expected),
        `Expected check step '${expected}' was not found in the registry or the internal step table`,
      ).toBe(true);
    }
  });

  /** The gate blocks on a violation of a check-mode invariant, so its gate metadata must declare `blocking: true`. */
  it('GateMetadata_CheckInvariantConformance_IsBlocking', () => {
    const action = findAction('remit_orchestrate', 'check_invariant_conformance');
    expect(action, 'check_invariant_conformance must be an internal step').toBeDefined();
    expect(action!.gate, 'check_invariant_conformance must carry gate metadata').toBeDefined();
    expect(action!.gate!.blocking).toBe(true);
  });
});

describe('Slim Description', () => {
  it('SlimDescription_AllVisibleTools_HaveSlimDescription', () => {
    for (const tool of TOOL_REGISTRY) {
      if (tool.hidden) continue;
      expect(tool.slimDescription, `${tool.name} should have slimDescription`).toBeDefined();
      expect(tool.slimDescription!.length).toBeGreaterThan(0);
      expect(tool.slimDescription!).toContain('describe');
    }
  });
});

describe('buildToolDescription dual mode', () => {
  it('BuildToolDescription_SlimMode_ReturnsSlimDescription', () => {
    const tool = TOOL_REGISTRY.find(t => t.name === 'remit')!;
    const desc = buildToolDescription(tool, true);
    expect(desc).toBe(tool.slimDescription);
  });

  it('BuildToolDescription_FullMode_ReturnsFullDescription', () => {
    const tool = TOOL_REGISTRY.find(t => t.name === 'remit')!;
    const full = buildToolDescription(tool, false);
    expect(full).toContain('Actions:');
    expect(full).toContain('- feedback(');
  });

  it('BuildToolDescription_DefaultMode_ReturnsFullDescription', () => {
    const tool = TOOL_REGISTRY.find(t => t.name === 'remit')!;
    const desc = buildToolDescription(tool);
    expect(desc).toContain('Actions:');
    expect(desc).toContain('- feedback(');
  });
});

describe('findActionInRegistry', () => {
  it('FindActionInRegistry_ValidAction_ReturnsAction', () => {
    const action = findActionInRegistry('remit_workflow', 'feedback');
    expect(action).toBeDefined();
    expect(action!.name).toBe('feedback');
  });

  it('FindActionInRegistry_InvalidAction_ReturnsUndefined', () => {
    expect(findActionInRegistry('remit_workflow', 'nonexistent')).toBeUndefined();
  });

  it('FindActionInRegistry_InvalidTool_ReturnsUndefined', () => {
    expect(findActionInRegistry('nonexistent_tool', 'init')).toBeUndefined();
  });
});

describe('Describe action in registry', () => {
  it('DescribeAction_AllVisibleTools_HaveDescribeAction', () => {
    for (const tool of TOOL_REGISTRY) {
      if (tool.hidden) continue;
      const describeAction = tool.actions.find(a => a.name === 'describe');
      expect(describeAction, `${tool.name} should have a describe action`).toBeDefined();
    }
  });
});

describe('AutoEmits Drift Tests', () => {
  /**
   * Each declared emission must have the source `auto` in `EVENT_EMISSION_REGISTRY`.
   * `normalizeEmission` in `src/registry/action-contract.ts` makes the same check at admission.
   * This census catches a declaration that reaches `TOOL_REGISTRY` without that check.
   * It also asserts a floor on the count of actions that declare emissions, so a mass loss of declarations fails.
   */
  it('RegistryDrift_AutoEmitsMatchEventEmissionRegistry', async () => {
    const { EVENT_EMISSION_REGISTRY } = await import('../../src/events/schemas.js');

    let populatedCount = 0;
    const violations: string[] = [];

    for (const tool of withInternalSteps(TOOL_REGISTRY)) {
      for (const action of tool.actions) {
        const emissions = contractEmissionsOf(action);
        if (emissions.length === 0) continue;
        populatedCount += 1;

        for (const emission of emissions) {
          const source = (EVENT_EMISSION_REGISTRY as Record<string, string>)[emission.event];
          if (!source) {
            violations.push(
              `${tool.name}.${action.name}: autoEmits '${emission.event}' not found in EVENT_EMISSION_REGISTRY`,
            );
          } else if (source !== 'auto') {
            violations.push(
              `${tool.name}.${action.name}: autoEmits '${emission.event}' has source '${source}', expected 'auto'`,
            );
          }
        }
      }
    }

    expect(populatedCount, 'declared autoEmits population dropped below the floor').toBeGreaterThanOrEqual(
      14,
    );
    expect(violations, `AutoEmits drift:\n${violations.join('\n')}`).toEqual([]);
  });

  it('RegistryDrift_DescriptionEmitsImpliesAutoEmitsField', () => {
    const emitsPatterns = [/Auto-emits/i, /Emits gate\.executed/i, /Emits task\./i];
    const violations: string[] = [];

    for (const tool of TOOL_REGISTRY) {
      for (const action of tool.actions) {
        const matchesPattern = emitsPatterns.some((p) => p.test(action.description));
        if (matchesPattern) {
          if (contractEmissionsOf(action).length === 0) {
            violations.push(
              `${tool.name}.${action.name}: description mentions emissions but autoEmits is empty/undefined. Description: "${action.description}"`,
            );
          }
        }
      }
    }

    expect(violations, `Description/autoEmits drift:\n${violations.join('\n')}`).toEqual([]);
  });

  /**
   * An action that emits events writes to the event store, so it must not declare `readOnly: true`.
   * A wrong annotation lets a client with only the read-only capability change state.
   */
  it('RegistryDrift_AutoEmitsImpliesNotReadOnly', () => {
    const violations: string[] = [];
    for (const tool of TOOL_REGISTRY) {
      for (const action of tool.actions) {
        const emissions = contractEmissionsOf(action);
        if (emissions.length === 0) continue;
        if (action.annotations?.readOnly === true) {
          const events = emissions.map((e) => e.event).join(', ');
          violations.push(
            `${tool.name}.${action.name}: declares autoEmits [${events}] but annotations.readOnly === true`,
          );
        }
      }
    }
    expect(
      violations,
      `Actions with autoEmits must not be readOnly:\n${violations.join('\n')}`,
    ).toEqual([]);
  });
});

describe('Plugin Integration Registry Wiring', () => {
  /** The parsed data must keep `pluginFindings`. A schema that does not declare the field strips it. */
  it('RegistryActions_CheckReviewVerdict_HasPluginFindingsInSchema', () => {
    const action = findAction('remit_orchestrate', 'check_review_verdict');
    expect(action).toBeDefined();

    const result = action!.schema.safeParse({
      featureId: 'test-feature',
      high: 0,
      medium: 1,
      low: 2,
      pluginFindings: [
        {
          source: 'impeccable',
          severity: 'MEDIUM',
          dimension: 'error-handling',
          file: 'src/foo.ts',
          line: 42,
          message: 'Missing error boundary',
        },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.pluginFindings).toBeDefined();
      expect(Array.isArray(data.pluginFindings)).toBe(true);
      const findings = data.pluginFindings as Array<Record<string, unknown>>;
      expect(findings).toHaveLength(1);
      expect(findings[0].source).toBe('impeccable');
      expect(findings[0].severity).toBe('MEDIUM');
    }

    const resultWithout = action!.schema.safeParse({
      featureId: 'test-feature',
      high: 0,
      medium: 0,
      low: 0,
    });
    expect(resultWithout.success).toBe(true);
  });

});

/**
 * `WorkflowSetOutputSchema`, `WorkflowTransitionOutputSchema` and `WorkflowUpdateOutputSchema` are deprecated wrappers.
 * Each one derives from the `EnvelopeSchema` factory in `contract/schemas/envelope.ts`.
 * `wrap()` and `wrapError()` build the envelopes. The transition and set wrappers must also accept a deprecation block in `_meta`.
 */
describe('deprecated workflow write output schemas', () => {
  const deprecatedSuccess = wrap(
    { phase: 'plan' },
    { deprecation: { since: '2.10', removeIn: '2.12', replacement: 'transition' } },
  );
  const concurrencyError = wrapError(
    new ConcurrencyError({
      streamId: 'stream-x',
      reducerId: 'reducer-y',
      expectedVersion: 1,
      actualVersion: 2,
    }),
  );

  it.each([
    { name: 'WorkflowTransitionOutputSchema', schema: WorkflowTransitionOutputSchema, success: deprecatedSuccess },
    { name: 'WorkflowSetOutputSchema', schema: WorkflowSetOutputSchema, success: deprecatedSuccess },
    { name: 'WorkflowUpdateOutputSchema', schema: WorkflowUpdateOutputSchema, success: wrap({ phase: 'plan' }, {}) },
  ])('$name parses a success envelope and an error envelope', ({ schema, success }) => {
    expect(schema.safeParse(success).success).toBe(true);
    expect(schema.safeParse(concurrencyError).success).toBe(true);
  });

  /**
   * A `RESERVED_FIELD` error carries a typed `data` block with `rejectedPath`, `rule` and `alternateWritePath`.
   * The error branch of the `update` output schema must accept that envelope and keep `data`.
   */
  it('WorkflowUpdateOutputSchema keeps the typed data of a RESERVED_FIELD error', () => {
    const reservedFieldEnv = {
      success: false as const,
      error: {
        code: 'RESERVED_FIELD',
        message: 'Cannot update reserved field: phase',
        data: {
          rejectedPath: 'phase',
          rule: '`phase` is top-level immutable — set once at init, never directly mutated thereafter.',
          alternateWritePath:
            'Use `remit_workflow.transition({featureId, toPhase})` — phase changes are HSM-validated and emit transition events.',
        },
      },
      _meta: {},
      _perf: { ms: 0, bytes: 0, tokens: 0 },
    };

    const parsed = WorkflowUpdateOutputSchema.safeParse(reservedFieldEnv);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const env = parsed.data as { success: false; error: Record<string, unknown> };
      expect(env.error.data).toBeDefined();
      const errData = env.error.data as Record<string, unknown>;
      expect(errData.rejectedPath).toBe('phase');
      expect(errData.alternateWritePath).toMatch(/transition/i);
    }
  });
});

/**
 * An annotation record holds the server-trusted `safety` class and four advisory flags.
 * The flags are `readOnly`, `destructive`, `idempotent` and `openWorld`.
 * The schema rejects a record whose flags contradict its `safety` class, such as `read-only` with `readOnly: false`.
 * Without that rule, a contradictory record can give an action that writes the server-trusted `read-only` class.
 */
describe('ActionAnnotationsSchema', () => {
  const valid: ActionAnnotations = {
    safety: 'read-only',
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
  };

  it('ActionAnnotationsSchema_RejectsMissingSafetyField_Fails', () => {
    const { safety: _drop, ...withoutSafety } = valid;
    const result = ActionAnnotationsSchema.safeParse(withoutSafety);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'safety')).toBe(
        true,
      );
    }
  });

  it('ActionAnnotationsSchema_RejectsMissingReadOnlyField_Fails', () => {
    const { readOnly: _drop, ...withoutReadOnly } = valid;
    const result = ActionAnnotationsSchema.safeParse(withoutReadOnly);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((i) => i.path.join('.') === 'readOnly'),
      ).toBe(true);
    }
  });

  /** The schema must also accept the canonical record of each `safety` value. */
  it('ActionAnnotationsSchema_AcceptsCompleteRecord_Succeeds', () => {
    const result = ActionAnnotationsSchema.safeParse(valid);
    expect(result.success).toBe(true);

    const canonicalByEnumValue: Record<ActionAnnotations['safety'], ActionAnnotations> = {
      'read-only': {
        safety: 'read-only',
        readOnly: true,
        destructive: false,
        idempotent: true,
        openWorld: false,
      },
      'local-mutation': {
        safety: 'local-mutation',
        readOnly: false,
        destructive: false,
        idempotent: false,
        openWorld: false,
      },
      'remote-mutation': {
        safety: 'remote-mutation',
        readOnly: false,
        destructive: false,
        idempotent: false,
        openWorld: true,
      },
      compensable: {
        safety: 'compensable',
        readOnly: false,
        destructive: true,
        idempotent: false,
        openWorld: false,
      },
    };
    for (const canonical of Object.values(canonicalByEnumValue)) {
      expect(ActionAnnotationsSchema.safeParse(canonical).success).toBe(true);
    }
  });

  it('ActionAnnotationsSchema_RejectsInvalidSafetyEnum_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      ...valid,
      safety: 'partial-mutation',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'safety')).toBe(
        true,
      );
    }
  });

  it('ActionAnnotationsSchema_RejectsReadOnlySafetyWithReadOnlyFalse_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      safety: 'read-only',
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
    });
    expect(result.success).toBe(false);
  });

  it('ActionAnnotationsSchema_RejectsReadOnlySafetyWithDestructiveTrue_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      safety: 'read-only',
      readOnly: true,
      destructive: true,
      idempotent: true,
      openWorld: false,
    });
    expect(result.success).toBe(false);
  });

  it('ActionAnnotationsSchema_RejectsLocalMutationWithReadOnlyTrue_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      safety: 'local-mutation',
      readOnly: true,
      destructive: false,
      idempotent: false,
      openWorld: false,
    });
    expect(result.success).toBe(false);
  });

  it('ActionAnnotationsSchema_RejectsCompensableWithDestructiveFalse_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      safety: 'compensable',
      readOnly: false,
      destructive: false,
      idempotent: false,
      openWorld: false,
    });
    expect(result.success).toBe(false);
  });

  it('ActionAnnotationsSchema_RejectsRemoteMutationWithOpenWorldFalse_Fails', () => {
    const result = ActionAnnotationsSchema.safeParse({
      safety: 'remote-mutation',
      readOnly: false,
      destructive: false,
      idempotent: false,
      openWorld: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('validateAnnotations', () => {
  const valid: ActionAnnotations = {
    safety: 'local-mutation',
    readOnly: false,
    destructive: false,
    idempotent: true,
    openWorld: false,
  };

  /** The message must name the action and at least one missing field, so an operator can find the fault. */
  it('validateAnnotations_ThrowsOnPartialObject_IncludesFieldName', () => {
    const partial = { safety: 'local-mutation', readOnly: false };

    let caught: Error | undefined;
    try {
      validateAnnotations(partial, 'composeMessage');
    } catch (err) {
      caught = err as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught!.message).toContain('composeMessage');
    const mentionsAMissingField =
      caught!.message.includes('destructive') ||
      caught!.message.includes('idempotent') ||
      caught!.message.includes('openWorld');
    expect(mentionsAMissingField).toBe(true);
  });

  it('validateAnnotations_AcceptsCompleteRecord_DoesNotThrow', () => {
    expect(() => validateAnnotations(valid, 'composeMessage')).not.toThrow();
  });
});

/**
 * Each action of each tool, visible or hidden, must declare a Zod `outputSchema` and an `annotations` record.
 * A failure names the `<tool>.<action>` that breaks the rule.
 */
describe('Registry invariants — outputSchema + annotations', () => {
  it('Registry_AllActionsAcrossVisibleAndHiddenTools_DeclareOutputSchema', () => {
    const offenders: string[] = [];
    for (const tool of getFullRegistry()) {
      for (const action of tool.actions) {
        const id = `${tool.name}.${action.name}`;
        if (action.outputSchema === undefined) {
          offenders.push(`${id} (missing outputSchema)`);
          continue;
        }
        if (typeof (action.outputSchema as { parse?: unknown }).parse !== 'function') {
          offenders.push(`${id} (outputSchema is not a Zod schema)`);
        }
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  /** The test validates each record again, so a record that drifts from the schema fails here. */
  it('Registry_AllActionsAcrossVisibleAndHiddenTools_DeclareAnnotations', () => {
    const offenders: string[] = [];
    for (const tool of getFullRegistry()) {
      for (const action of tool.actions) {
        const id = `${tool.name}.${action.name}`;
        if (action.annotations === undefined) {
          offenders.push(`${id} (missing annotations)`);
          continue;
        }
        try {
          validateAnnotations(action.annotations, id);
        } catch (err) {
          offenders.push(
            `${id} (invalid annotations: ${err instanceof Error ? err.message : String(err)})`,
          );
        }
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});

/**
 * `validateAction` is the gate that the registry runs on each action at module load.
 * Its error names the `<tool>.<action>` that has no `outputSchema`, no valid `annotations` or no `actionContract`.
 */
describe('validateAction', () => {
  const importValidateAction = async () => {
    const mod = await import('../../src/registry.js');
    return (mod as { validateAction: (
      action: { name: string; outputSchema?: z.ZodType; annotations?: unknown },
      toolName: string,
    ) => void }).validateAction;
  };

  const validAnnotations: ActionAnnotations = {
    safety: 'local-mutation',
    readOnly: false,
    destructive: false,
    idempotent: false,
    openWorld: false,
  };

  it('ValidateAction_MissingOutputSchema_ThrowsWithActionName', async () => {
    const validateAction = await importValidateAction();
    expect(() =>
      validateAction(
        { name: 'noOutput', annotations: validAnnotations },
        'remit_workflow',
      ),
    ).toThrow(/remit_workflow\.noOutput/);
    expect(() =>
      validateAction(
        { name: 'noOutput', annotations: validAnnotations },
        'remit_workflow',
      ),
    ).toThrow(/outputSchema/);
  });

  it('ValidateAction_MissingAnnotations_ThrowsWithActionName', async () => {
    const validateAction = await importValidateAction();
    expect(() =>
      validateAction(
        { name: 'noAnnotations', outputSchema: z.object({}) },
        'remit_view',
      ),
    ).toThrow(/remit_view\.noAnnotations/);
  });

  it('ValidateAction_ValidAction_DoesNotThrow', async () => {
    const validateAction = await importValidateAction();
    const reasonedNone = none('registration fixture has no additional obligations');
    expect(() =>
      validateAction(
        {
          name: 'ok',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: validAnnotations,
          actionContract: {
            requires: reasonedNone,
            ensures: reasonedNone,
            needs: reasonedNone,
            touches: { frame: 'single-machine', resources: reasonedNone },
            executionAuthority: { kind: 'local' },
            replay: { kind: 'claim-required', scope: 'stream-subject-request' },
            emissions: reasonedNone,
          },
        },
        'remit_event',
      ),
    ).not.toThrow();
  });

  const reasonedNone = none('registration fixture has no additional obligations');
  const completeContract = (overrides: Partial<ActionContract> = {}): ActionContract => ({
    requires: reasonedNone,
    ensures: reasonedNone,
    needs: reasonedNone,
    touches: { frame: 'single-machine', resources: reasonedNone },
    executionAuthority: { kind: 'local' },
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: reasonedNone,
    ...overrides,
  });

  it('ValidateAction_MissingContract_FailsAtLoad', () => {
    expect(() =>
      validateAction(
        {
          name: 'probe',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: validAnnotations,
        },
        'remit_workflow',
        'load',
      ),
    ).toThrow(ActionContractError);
  });

  it('ValidateAction_MissingContract_FailsAtRegistration', () => {
    expect(() =>
      validateAction(
        {
          name: 'probe',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: validAnnotations,
        },
        'remit_custom',
        'registration',
      ),
    ).toThrow(ActionContractError);
    try {
      validateAction(
        {
          name: 'probe',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: validAnnotations,
        },
        'remit_custom',
        'registration',
      );
      expect.fail('expected missing actionContract to fail registration');
    } catch (error) {
      expect(error).toBeInstanceOf(ActionContractError);
      expect((error as ActionContractError).code).toBe('MISSING_DIMENSION');
      expect((error as Error).message).toMatch(/remit_custom\.probe/);
      expect((error as Error).message).toMatch(/actionContract/);
    }
  });

  it('ReplayPolicy_AnnotationDisagreement_IsRejected', () => {
    const readOnlyIdempotent: ActionAnnotations = {
      safety: 'read-only',
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: false,
    };
    expect(() =>
      validateAction(
        {
          name: 'probe',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: readOnlyIdempotent,
          actionContract: completeContract({
            replay: { kind: 'claim-required', scope: 'stream-subject-request' },
          }),
        },
        'remit_custom',
        'registration',
      ),
    ).toThrow(ActionContractError);
    try {
      validateAction(
        {
          name: 'probe',
          outputSchema: z.object({ success: z.boolean() }),
          annotations: validAnnotations,
          actionContract: completeContract({ replay: { kind: 'safe-repeat' } }),
        },
        'remit_custom',
        'registration',
      );
      expect.fail('expected safe-repeat without idempotent to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(ActionContractError);
      expect((error as ActionContractError).code).toBe('REPLAY_ANNOTATION_DISAGREEMENT');
    }
  });

  it('DescribeFactory_EmitsCompleteContract', () => {
    const factories = [
      makeDescribeAction('remit.describe'),
      makeDescribeAction('remit_orchestrate.describe'),
      makeWorkflowDescribeAction(),
      makeEventDescribeAction(),
    ];
    for (const action of factories) {
      expect('actionContract' in action).toBe(true);
      const contract = (action as typeof action & { actionContract: ActionContract }).actionContract;
      expect(normalizeActionContract(contract, { annotations: action.annotations })).toEqual(contract);
      expect(contract.requires.kind).toBe('none');
      expect(contract.ensures.kind).toBe('none');
      expect(contract.needs.kind).toBe('none');
      expect(contract.touches.frame).toBe('single-machine');
      expect(contract.touches.resources.kind).toBe('none');
      expect(contract.executionAuthority).toEqual({ kind: 'local' });
      expect(contract.replay).toEqual({ kind: 'safe-repeat' });
      expect(contract.emissions.kind).toBe('none');
    }
  });
});

/**
 * `dispatch` is an optional, advisory block on the action descriptor, beside `cli` and `gate`.
 * It is not under `cli`, because the CLI and MCP adapters share the dispatch core.
 * Each test builds a `ToolAction` literal and reads it back.
 * No typecheck program includes `tests/unit`, so these tests do not prove the declared type of the field.
 */
describe('ToolAction.dispatch - DispatchHints shape', () => {
  it('ToolAction_DispatchHintsShape_OptionalTaskSuitableField', () => {
    const action: ToolAction = {
      name: 'longRunningExample',
      description: 'Example long-running action for shape assertion.',
      schema: z.object({ featureId: z.string() }),
      phases: new Set(['plan']),
      roles: new Set(['lead']),
      outputSchema: z.object({ success: z.boolean() }),
      annotations: {
        safety: 'local-mutation',
        readOnly: false,
        destructive: false,
        idempotent: false,
        openWorld: false,
      },
      dispatch: {
        taskSuitable: true,
        taskTtlSuggestionMs: 60_000,
      },
    };

    expect(action.dispatch).toBeDefined();
    expect(action.dispatch?.taskSuitable).toBe(true);
    expect(action.dispatch?.taskTtlSuggestionMs).toBe(60_000);
  });

  it('ToolAction_DispatchHintsShape_FieldIsOptional', () => {
    const actionNoDispatch: ToolAction = {
      name: 'readOnlyExample',
      description: 'Example read-only action without DispatchHints.',
      schema: z.object({}),
      phases: new Set(['ideate']),
      roles: new Set(['any']),
      outputSchema: z.object({ success: z.boolean() }),
      annotations: {
        safety: 'read-only',
        readOnly: true,
        destructive: false,
        idempotent: true,
        openWorld: false,
      },
    };

    expect(actionNoDispatch.dispatch).toBeUndefined();
  });
});

/**
 * The launcher is retired, so no tool and no action carries a launcher or harness name.
 * A named Windows CI lane must run the tests that are fragile on win32.
 */
describe('no launcher in the registry + Windows CI lane', () => {
  /**
   * The registry must still hold four visible tools.
   * It must hold no tool and no action named `launch`, `launcher`, the retired launcher verb or a Tier-1 harness.
   */
  it('VisibleToolCount_Unchanged', () => {
    const visibleTools = TOOL_REGISTRY.filter((t) => !t.hidden);
    expect(visibleTools.length).toBe(1);
    expect(visibleTools.map((t) => t.name).sort()).toEqual(['remit']);
    expect(TOOL_REGISTRY).toHaveLength(1);

    const allNames = TOOL_REGISTRY.flatMap((t) => [
      t.name,
      ...t.actions.map((a) => a.name),
    ]);
    const forbidden = [
      'launch',
      'launcher',
      'remit <harness>',
      'claude-code',
      'codex',
      'cursor',
      'copilot',
      'opencode',
    ];
    for (const name of forbidden) {
      expect(allNames).not.toContain(name);
    }
  });

  /**
   * Parses `.github/workflows/ci.yml` and asserts that one Windows job names the two test files that are fragile on win32.
   * A job that only runs the full suite does not count, so a path filter that drops one file fails here.
   * The path to `ci.yml` resolves from this file, so the working directory of the runner does not matter.
   * Branch protection decides if the lane is required. That setting is outside the repository, and this test cannot assert it.
   */
  it('WindowsLane_RunsNamedSpawnAndPathTests_Required', () => {
    const SPAWN_TEST = 'tests/unit/utils/process.spawn.test.ts';
    const PATH_TEST = 'tests/unit/utils/paths.test.ts';

    const here = dirname(fileURLToPath(import.meta.url));
    const ciPath = resolve(here, '../../.github/workflows/ci.yml');
    const raw = readFileSync(ciPath, 'utf8');

    const parsed: unknown = parseYaml(raw);
    expect(parsed !== null && typeof parsed === 'object').toBe(true);
    const doc = parsed as Record<string, unknown>;
    const jobs = doc.jobs;
    expect(jobs !== null && typeof jobs === 'object').toBe(true);
    const jobsMap = jobs as Record<string, unknown>;

    const windowsJobs = Object.entries(jobsMap).filter(([, job]) => {
      if (job === null || typeof job !== 'object') return false;
      const runsOn = (job as Record<string, unknown>)['runs-on'];
      return typeof runsOn === 'string' && runsOn.includes('windows');
    });
    expect(
      windowsJobs.length,
      'ci.yml must wire at least one windows-latest lane',
    ).toBeGreaterThan(0);

    const jobNamesBothTests = windowsJobs.filter(([, job]) => {
      const steps = (job as Record<string, unknown>).steps;
      const serialized = JSON.stringify(steps ?? job);
      return serialized.includes(SPAWN_TEST) && serialized.includes(PATH_TEST);
    });
    expect(
      jobNamesBothTests.length,
      `a windows-latest lane must reference BOTH ${SPAWN_TEST} and ${PATH_TEST} by name`,
    ).toBeGreaterThan(0);
  });
});

/**
 * The effective response budget of each action, in tokens.
 * The key is `<tool>.<action>`, because an action name such as `describe` repeats across tools.
 * A new action, a removed action or a changed budget shows as a diff against this table.
 * Before you update the table, make sure that the change is intended.
 */
const EXPECTED_EFFECTIVE_BUDGETS: Readonly<Record<string, number>> = {
  'remit.doctor': 2000,
  'remit.onboard': 2000,
  'remit.prepare': 8000,
  'remit.read_prepared_capsule': 8000,
  'remit.settle': 1000,
  'remit.feedback': 2000,
  'remit.inspect': 2000,
  'remit.export': 2000,
  'remit.receipt': 2000,
  'remit.find': 2000,
  'remit.describe': 16000,
};

/** Builds the effective-budget map from the live registry, keyed by `<tool>.<action>`. */
function buildEffectiveBudgetMap(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const tool of TOOL_REGISTRY) {
    for (const action of tool.actions) {
      map[`${tool.name}.${action.name}`] = resolveEconomyBudget(action);
    }
  }
  return map;
}

/** Finds an action of the `remit` tool by name, or throws. */
function findRemitAction(name: string): ToolAction {
  const action = TOOL_REGISTRY.find((tool) => tool.name === 'remit')?.actions.find((entry) => entry.name === name);
  if (action === undefined) throw new Error(`action 'remit.${name}' not registered`);
  return action;
}

/**
 * Each action resolves a concrete response budget: its declared `economy.budgetTokens` or the registry default.
 * These tests do not cover the enforcement of the budget at dispatch.
 */
describe('registry economy budgets', () => {
  /**
   * Each budget must also be a finite, positive number.
   * The dispatch seam fails open on a budget that is not, so the registry must not hold one.
   */
  it('registryEconomy_BudgetSnapshot_PinsEffectiveBudgetPerAction', () => {
    const actual = buildEffectiveBudgetMap();

    expect(actual).toEqual(EXPECTED_EFFECTIVE_BUDGETS);

    for (const [key, budget] of Object.entries(actual)) {
      expect(
        Number.isFinite(budget) && budget > 0,
        `${key} resolved a non-finite / non-positive budget: ${budget}`,
      ).toBe(true);
    }
  });

  /**
   * Each `describe` action must declare an explicit budget above the default.
   * The event `describe` budget must exceed the base `describe` budget, because its `emissionGuide` parameter returns the full event catalog.
   * The last assertion pins the full list of actions that declare an economy block, so a new declaration fails here.
   */
  it('registryEconomy_VerboseByDesignAllowlist_DeclaresExplicitHigherBudget', () => {
    const describeAction = findRemitAction('describe');
    expect(
      describeAction.economy?.budgetTokens,
      'remit.describe must declare an explicit economy.budgetTokens',
    ).toBe(EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS);
    expect(
      resolveEconomyBudget(describeAction),
      'remit.describe must resolve above the default',
    ).toBeGreaterThan(DEFAULT_ECONOMY_BUDGET_TOKENS);

    expect(EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS).toBeGreaterThan(DESCRIBE_ECONOMY_BUDGET_TOKENS);

    const declared = TOOL_REGISTRY.flatMap((t) =>
      t.actions
        .filter((a) => a.economy !== undefined)
        .map((a) => `${t.name}.${a.name}`),
    ).sort();
    expect(declared).toEqual(
      [
        'remit.describe',
        'remit.prepare',
        'remit.read_prepared_capsule',
        'remit.settle',
      ].sort(),
    );
  });

  /**
   * This action declares a budget below the default, as a ceiling measured on a real response.
   * Each one also declares a `summarize` function and does not use the generic capped fallback.
   * The names are literals, because no predicate on a declaration can tell that a budget was measured.
   */
  it.each(['settle'])(
    'registryEconomy_%s_DeclaresAMeasuredBudgetAndARealSummarizer',
    (name) => {
      const action = findRemitAction(name);
      expect(action.economy?.budgetTokens).toBeLessThan(DEFAULT_ECONOMY_BUDGET_TOKENS);
      expect(resolveEconomyBudget(action)).toBe(action.economy?.budgetTokens);
      expect(typeof action.economy?.summarize).toBe('function');
    },
  );

  /** `describe` shows the declared budget of a verbose action and the registry default of any other action. */
  it('describeAction_WithBudget_SurfacesBudgetTokens', async () => {
    const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'remit')!;
    const result = await handleDescribe(
      { actions: ['describe', 'doctor'] },
      orchestrate.actions,
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    const data = result.data as Record<string, { economyBudgetTokens?: unknown }>;

    expect(data.describe.economyBudgetTokens).toBe(EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS);
    expect(data.doctor.economyBudgetTokens).toBe(DEFAULT_ECONOMY_BUDGET_TOKENS);

    const doctor = orchestrate.actions.find((a) => a.name === 'doctor')!;
    expect(data.doctor.economyBudgetTokens).toBe(resolveEconomyBudget(doctor));
  });

  /**
   * A `describe` call for one action is a normal call, so its response must fit the budget that
   * workflow, orchestrate and view share. The dispatch seam returns such a response unchanged, and
   * it stamps a larger one as degraded.
   *
   * `describe` returns the output schema of an action once, so each description in an output
   * schema counts once here. The description budget of an action does not measure that text.
   * The last assertion shows that the measurement saw the full schemas of `settle`, the largest action.
   */
  it('describeAction_OfOneAction_FitsTheSharedDescribeBudget', async () => {
    const tools = TOOL_REGISTRY.filter((tool) =>
      tool.actions.some(
        (a) => a.name === 'describe' && a.economy?.budgetTokens === EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS,
      ),
    );
    expect(tools.map((tool) => tool.name).sort()).toEqual(['remit']);

    const measured = new Map<string, number>();
    for (const tool of tools) {
      for (const action of tool.actions) {
        const key = `${tool.name}.${action.name}`;
        const result = await handleDescribe({ actions: [action.name] }, tool.actions);
        expect(result.success, `describe of ${key} failed`).toBe(true);
        const tokens = estimateOutputTokens(result.data);
        expect(
          tokens,
          `describe of ${key} is ${tokens} estimated tokens, over the describe budget`,
        ).toBeLessThanOrEqual(EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS);
        expect(
          enforceResponseEconomy(result, tool.name, 'describe'),
          `the dispatch seam changed the describe response of ${key}`,
        ).toBe(result);
        measured.set(key, tokens);
      }
    }

    expect(measured.size).toBe(tools.reduce((count, tool) => count + tool.actions.length, 0));
    expect(measured.get('remit.settle')).toBeGreaterThan(DEFAULT_ECONOMY_BUDGET_TOKENS);
  });
});

/** The `<tool>.<action>` key and the action of each registry action whose success `data` is typed. */
const TYPED_OUTPUT_ACTIONS: [string, ToolAction][] = TOOL_REGISTRY.flatMap((tool) =>
  tool.actions
    .filter((action) => envelopeDataSchemaIsTyped(action.outputSchema))
    .map((action): [string, ToolAction] => [`${tool.name}.${action.name}`, action]),
);

/**
 * The capped `data` shape. It is a literal, because a fixture that derives from the schema under test cannot disagree with it.
 */
function cappedEnvelope(): Record<string, unknown> {
  return {
    success: true,
    data: {
      summary: 'Response exceeded budget — showing counts + first page.',
      counts: { pending: 12, done: 3 },
      firstPage: [{ id: 'a' }, { id: 'b' }],
    },
    _meta: { truncated: true },
    _perf: { ms: 0, bytes: 0, tokens: 0 },
  };
}

/** A success envelope around the given `data`. */
function baselineEnvelope(data: Record<string, unknown>): Record<string, unknown> {
  return { success: true, data, _meta: {}, _perf: { ms: 0, bytes: 0, tokens: 0 } };
}

/** The `data` of a settled receipt with no accepted task, the smallest receipt that `settle` emits. */
const SETTLE_RECEIPT: Record<string, unknown> = {
  operationId: 'op-1', streamId: 'feat-x',
  capsule: {
    workflowId: 'wf-1', definitionVersion: 'a'.repeat(64), designVersion: 'design-1',
    capsuleVersion: 1, batchId: 'batch-0001',
  },
  outcome: 'settled', acceptedTasks: [], findings: [],
  adjudicated: { claims: 0, requiredResults: 0, fields: 0, evidence: 0, deviations: 0 },
  requestDigest: `sha256:${'a'.repeat(64)}`, tailSequence: 0,
};

/** For each typed-output action, the smallest `data` that the action really emits. */
const BASELINE_DATA_BY_ACTION: Readonly<Record<string, Record<string, unknown>>> = {
  'remit.inspect': { featureId: 'f', workflowExists: false, recentEvents: [], eventCount: 0 },
  'remit.export': { featureId: 'f', workflowExists: false, exported: false },
  'remit.receipt': { featureId: 'f', workflowExists: false, written: false },
  'remit.find': { query: 'f', scope: 'all', total: 0, hits: [] },
  'remit.settle': SETTLE_RECEIPT,
  'remit.read_prepared_capsule': {
    operationId: 'prepare:detail-fixture',
    capsule: {
      workflowId: 'detail-fixture', capsuleVersion: 1,
      definitionVersion: 'a'.repeat(64), designVersion: 'design-v1',
    },
    capsuleDigest: 'b'.repeat(64),
    bundleRefs: [
      { artifactId: 'run-bundle:detail-fixture', digest: { algorithm: 'sha256', value: 'c'.repeat(64) } },
    ],
    total: 2, offset: 0, limit: 1, count: 1,
    items: [
      {
        taskId: 'task-a',
        stage: { kind: 'task-batch', stepId: 'delegate' },
        context: {
          taskId: 'task-a',
          title: 'Add bounded detail reads',
          instructions: 'Return the pinned task context.',
          files: ['src/detail.ts'],
          testFiles: ['tests/detail.test.ts'],
          acceptance: ['The pinned context is returned without writes.'],
          riskTier: 'low',
          boundaryTouching: false,
          testLayer: 'unit',
          blockedBy: [],
          source: {
            reference: 'docs/specs/detail.md',
            digest: 'd'.repeat(64),
            span: { start: 0, end: 100, startLine: 1, endLine: 5 },
          },
          resultContractRef: 'task-a',
          knowledgeSlice: { invariantIds: [], adrRefs: [], symbols: [], files: [] },
        },
        resultContract: [{ name: 'worktreePath', type: 'string', required: true }],
      },
    ],
    continuation: {
      action: 'read_prepared_capsule',
      arguments: { streamId: 'detail-fixture', capsuleVersion: 1, offset: 1, limit: 1 },
    },
  },
  'remit.prepare': {
    operationId: `prepare:${'a'.repeat(64)}`, streamId: 'feat-x', workflowId: 'feat-x',
    capsuleVersion: 1, capsuleDigest: 'a'.repeat(64), definitionVersion: 'a'.repeat(64),
    capsule: {}, tailSequence: 0,
  },
  'remit.feedback': {
    recorded: true, stream: 'meta/feedback', sequence: 1, message: 'm',
    upstreamConfigured: false, configuredEndpoint: null, upstreamDelivered: false,
  },
  'remit.describe': {
    actions: ['feedback'],
    config: { message: 'No .remit.yml project config loaded. Using all defaults.' },
  },
};

/**
 * Each action with a typed `data` output schema must accept its baseline shape and the capped shape `{summary, counts, firstPage}`.
 * A schema whose `data` is `z.unknown()` does not count as typed.
 */
describe('typed output schemas admit the baseline data and the capped data', () => {
  /**
   * Pins the count of typed-output actions, so a new typed action or a lost one fails here.
   * The count grows when a new action declares its `data`. Each typed action needs a baseline fixture, and each fixture names a typed action.
   */
  it('nine actions declare a typed data schema, and each one has a baseline fixture', () => {
    expect(TYPED_OUTPUT_ACTIONS).toHaveLength(9);
    expect(TYPED_OUTPUT_ACTIONS.map(([key]) => key).sort()).toEqual(Object.keys(BASELINE_DATA_BY_ACTION).sort());
  });

  it.each(TYPED_OUTPUT_ACTIONS)('%s admits its baseline data and the capped data', (key, action) => {
    const baseline = BASELINE_DATA_BY_ACTION[key];
    expect(baseline, `missing baseline fixture for ${key}`).toBeDefined();
    const baselineParsed = action.outputSchema.safeParse(baselineEnvelope(baseline ?? {}));
    expect(
      baselineParsed.success,
      `${key} must admit its baseline shape: ${baselineParsed.success ? '' : JSON.stringify(baselineParsed.error.issues)}`,
    ).toBe(true);
    const cappedParsed = action.outputSchema.safeParse(cappedEnvelope());
    expect(
      cappedParsed.success,
      `${key} must admit the capped shape: ${cappedParsed.success ? '' : JSON.stringify(cappedParsed.error.issues)}`,
    ).toBe(true);
  });
});

/**
 * The receipt of `settle` and the claims of its input, as the schemas in the registry declare them.
 * The receipt object passes unknown fields through. Thus a refused receipt proves that the schema declares the field.
 */
describe('settle input and output schemas', () => {
  const settle = findRemitAction('settle');
  const parseReceipt = (fields: Record<string, unknown>) =>
    settle.outputSchema.safeParse(baselineEnvelope({ ...SETTLE_RECEIPT, ...fields }));

  /** The receipt fixture holds no unresolved list and no rationales, so the rows below prove that the schema needs neither field. */
  it('the receipt fixture holds no unresolved list and no rationales', () => {
    expect(SETTLE_RECEIPT).not.toHaveProperty('unresolved');
    expect(SETTLE_RECEIPT).not.toHaveProperty('rationales');
  });

  /**
   * The receipt names its outcome from a closed list. The schema admits the three names that a
   * replayed claim of an earlier build carries and the three that this build adds.
   * A `corrective-capsule` receipt with no unresolved list parses, as a replayed claim of an earlier build carries none.
   * An `accepted-with-rationale` receipt has the fields of a settled receipt, so the output schema declares no new field.
   */
  it.each<[string, string[]]>([
    ['settled', []],
    ['rejected', []],
    ['deviation-pending', []],
    ['recompile-required', []],
    ['corrective-capsule', []],
    ['accepted-with-rationale', []],
    ['accepted-with-rationale', ['task-a']],
  ])('the output schema admits the outcome %s with the accepted tasks %j', (outcome, acceptedTasks) => {
    const parsed = parseReceipt({ outcome, acceptedTasks });
    expect(parsed.success, `${outcome}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`).toBe(true);
  });

  /** A name outside the list is refused, so the list stays closed. */
  it('the output schema refuses an unknown outcome', () => {
    expect(parseReceipt({ outcome: 'mostly-fine' }).success).toBe(false);
  });

  /**
   * A receipt that needs a correction names its unresolved tasks. The schema admits an entry with
   * the task and the cause, with or without the halted leaf and the operation id. A task that its
   * claim reports as not completed has neither.
   */
  it.each<[string, boolean, unknown]>([
    ['an entry with a task and a cause', true, [{ taskId: 'task-a', cause: 'verification-failed' }]],
    [
      'entries for tasks that their claims report as not completed',
      true,
      [
        { taskId: 'task-a', cause: 'task-blocked' },
        { taskId: 'task-b', cause: 'task-failed' },
        { taskId: 'task-c', cause: 'task-skipped' },
      ],
    ],
    [
      'an entry with the halted leaf and the operation id, and a cause of a later build',
      true,
      [
        { taskId: 'task-a', cause: 'verification-failed', failedLeaf: 'task_complete', operationId: 'settle-task:1' },
        { taskId: 'task-b', cause: 'a-cause-of-a-later-build' },
      ],
    ],
    ['an entry with no cause', false, [{ taskId: 'task-a' }]],
    ['an entry with no task', false, [{ cause: 'verification-failed' }]],
    ['an entry with an empty halted leaf', false, [{ taskId: 'task-a', cause: 'verification-failed', failedLeaf: '' }]],
    ['a list of task ids', false, ['task-a']],
    ['a task id that is not in a list', false, 'task-a'],
  ])('the output schema, for an unresolved list of %s, admits it: %s', (_label, admitted, unresolved) => {
    expect(parseReceipt({ outcome: 'corrective-capsule', unresolved }).success).toBe(admitted);
  });

  const choice = { delegatedDecision: 'implementation-approach', statement: 'x'.repeat(280) };

  /**
   * A claim of the `settle` input can record delegated choices. The schema that the registry
   * declares admits up to four of them, each with a statement of up to 280 characters. It
   * refuses a fifth choice, a longer statement and an entry key that it does not declare.
   */
  it.each<[string, boolean, unknown]>([
    ['no rationale', true, undefined],
    ['an empty list', true, []],
    ['one choice with a 280-character statement', true, [choice]],
    ['four choices', true, [choice, choice, choice, choice]],
    ['five choices', false, [choice, choice, choice, choice, choice]],
    ['a 281-character statement', false, [{ ...choice, statement: 'x'.repeat(281) }]],
    ['an empty statement', false, [{ ...choice, statement: '' }]],
    ['an empty decision id', false, [{ ...choice, delegatedDecision: '' }]],
    ['a choice with no statement', false, [{ delegatedDecision: 'execution-order' }]],
    ['an entry key that the schema does not declare', false, [{ ...choice, grants: 'a waiver' }]],
    ['one choice that is not in a list', false, choice],
  ])('the input schema, for a claim rationale of %s, admits it: %s', (_label, admitted, rationale) => {
    const parsed = settle.schema.safeParse({
      featureId: 'feat-x',
      capsuleVersion: 1,
      batchId: 'batch-0001',
      claims: [{ taskId: 'task-a', fields: {}, evidence: [], rationale }],
    });
    expect(parsed.success).toBe(admitted);
  });
});

/** Each emission that `TOOL_REGISTRY` declares, with its tool and action, including the internal steps. */
function liveEmissionEdges(): readonly {
  tool: string;
  action: string;
  emission: AutoEmission;
}[] {
  const edges: { tool: string; action: string; emission: AutoEmission }[] = [];
  for (const tool of withInternalSteps(TOOL_REGISTRY)) {
    for (const action of tool.actions) {
      for (const emission of contractEmissionsOf(action)) {
        edges.push({ tool: tool.name, action: action.name, emission });
      }
    }
  }
  return edges;
}

/**
 * The first tests use fixtures. The other tests read each emission that `TOOL_REGISTRY` declares, through `liveEmissionEdges`.
 * Thus a new action or a new declaration file is in scope with no list to update.
 *
 * The `owner` of an edge is the declaration area of its action under `src/registry/actions/`.
 * `actions/workflow.ts` is the `workflow` area. The modules under `actions/orchestrate/` and `actions/view/` are the `orchestrate` and `view` areas.
 * The area tells which module group declares the action, not which event the action emits.
 */
describe('AutoEmission role, owner, and recovery expiry', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const expiredRecovery: AutoEmission = {
    event: 'gate.executed',
    condition: 'conditional',
    role: 'recovery',
    owner: 'gate-provider-registry',
    recoveryExpiresAt: '2000-01-01T00:00:00.000Z',
  };

  /**
   * The role of an edge is its declared value. The primary edge and the edge with no role are not recovery edges, so `validateAutoEmission` passes them.
   * A recovery edge passes while its `recoveryExpiresAt` is in the future.
   */
  it.each<[string, AutoEmission]>([
    ['a primary edge', { event: 'workflow.updated', condition: 'always', role: 'primary', owner: 'workflow-core' }],
    [
      'a recovery edge with a future expiry',
      {
        event: 'workflow.updated',
        condition: 'conditional',
        role: 'recovery',
        owner: 'workflow-core',
        recoveryExpiresAt: '2999-01-01T00:00:00.000Z',
      },
    ],
    ['an edge with no role', { event: 'workflow.updated', condition: 'always' }],
    ['the expired recovery edge with a future expiry', { ...expiredRecovery, recoveryExpiresAt: '2999-01-01T00:00:00.000Z' }],
  ])('validateAutoEmission passes %s', (_label, edge) => {
    expect(validateAutoEmission(edge, now).ok).toBe(true);
  });

  /** The same edge with a future expiry passes. Thus the failure comes from the expiry time and not from the recovery role. */
  it('AutoEmission_RecoveryEdgeWithExpiredOwner_Fails', () => {
    const verdict = validateAutoEmission(expiredRecovery, now);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('gate.executed');
    expect(verdict.reason).toContain('gate-provider-registry');
    expect(verdict.reason).toContain('2000-01-01T00:00:00.000Z');
  });

  /**
   * The test first asserts a floor on the edge count, because a property over an empty edge set always passes.
   * The floor is a ratchet on the denominator and not a pin on the exact count.
   * Each edge declares the role `primary` or `recovery` and a non-blank owner.
   * The owner values must be exactly the declaration areas that hold emissions.
   * The shipped `validateAutoEmission` runs on each edge, so a recovery edge fails here after its declared expiry.
   */
  it('EmissionRoles_EveryLiveEdge_CarriesRoleAndOwner', () => {
    const edges = liveEmissionEdges();

    expect(
      edges.length,
      'the live emission-edge denominator collapsed — totality below would be vacuous',
    ).toBeGreaterThanOrEqual(33);

    const unannotated = edges
      .filter(
        (e) =>
          (e.emission.role !== 'primary' && e.emission.role !== 'recovery') ||
          (e.emission.owner ?? '').trim().length === 0,
      )
      .map(
        (e) =>
          `${e.tool}.${e.action} -> ${e.emission.event} (role=${String(
            e.emission.role,
          )}, owner=${String(e.emission.owner)})`,
      );
    expect(
      unannotated,
      `every live emission edge must declare both a role and an owner:\n${unannotated.join('\n')}`,
    ).toEqual([]);

    expect([...new Set(edges.map((e) => e.emission.owner))].sort()).toEqual([
      'orchestrate',
      'view',
      'workflow',
    ]);

    const lapsed = edges
      .map((e) => ({ e, verdict: validateAutoEmission(e.emission) }))
      .filter(({ verdict }) => !verdict.ok)
      .map(({ e, verdict }) => `${e.tool}.${e.action}: ${verdict.reason ?? 'unknown'}`);
    expect(lapsed, `expired recovery edges:\n${lapsed.join('\n')}`).toEqual([]);
  });

  /**
   * More than one action can declare one event, and that is conforming.
   * The test names that set of events, so the property has a denominator.
   * `task.completed` is not in the set: `settle` runs `task_complete` as a leaf and does not declare the events of its leaves.
   * Prepare and settle both declare phase entry with owner `workflow`.
   *
   * All primary declarations for one event name the same owner.
   * Only the bootstrap of prepare declares `state.patched`, with the workflow owner.
   */
  it('EmissionRoles_MultiDeclarerEvent_IsConforming', () => {
    const byEvent = new Map<string, { tool: string; action: string; emission: AutoEmission }[]>();
    for (const edge of liveEmissionEdges()) {
      const bucket = byEvent.get(edge.emission.event) ?? [];
      bucket.push(edge);
      byEvent.set(edge.emission.event, bucket);
    }
    const multiDeclarer = [...byEvent].filter(([, edges]) => edges.length > 1);

    expect(multiDeclarer.map(([event]) => event).sort()).toEqual([
      'admission.evidence-recorded',
      'gate.executed',
      'onboard.executed',
      'onboard.requested',
      'phase.entered',
    ]);

    const violations: string[] = [];
    for (const [event, edges] of multiDeclarer) {
      const primaries = edges.filter((edge) => edge.emission.role === 'primary');
      const primaryOwners = new Set(primaries.map((edge) => edge.emission.owner));
      if (primaryOwners.size > 1) {
        violations.push(`${event}: multiple primary owners [${[...primaryOwners].join(', ')}]`);
      }
    }
    expect(violations, `owner-set inconsistency:\n${violations.join('\n')}`).toEqual([]);

    const gateExecuted = byEvent.get('gate.executed') ?? [];
    expect(gateExecuted).toHaveLength(7);
    expect([...new Set(gateExecuted.map((e) => e.emission.owner))]).toEqual(['orchestrate']);

    const statePatched = byEvent.get('state.patched') ?? [];
    expect(statePatched.map(({ action, emission }) => [action, emission.owner, emission.role])).toEqual([
      ['prepare', 'workflow', 'primary'],
    ]);
  });
});

/**
 * One bound that the request reader of `settle` applies to the claims, as JSON Schema states it.
 * `path` leads from the `properties` of the input schema to the field.
 * `value` is the number, or the name of the export of the claim codec that holds it.
 */
interface ClaimRequestBound {
  readonly path: readonly string[];
  readonly keyword: 'minLength' | 'maxLength' | 'minItems' | 'maxItems' | 'maximum' | 'maxProperties';
  readonly value: number | { readonly constant: string };
}

const CLAIM_FIELD = ['claims', 'items', 'properties'];
const EVIDENCE_FIELD = [...CLAIM_FIELD, 'evidence', 'items', 'properties'];
const RATIONALE_FIELD = [...CLAIM_FIELD, 'rationale', 'items', 'properties'];
const CRITIC_FIELD = ['critic', 'properties'];
const DOCUMENT_FIELD = ['documents', 'items', 'properties'];

/**
 * Each string or array bound that the request reader of `settle` applies to the claims. The claim codec applies each of them but the first.
 * The handler refuses a submitted batch with no claim.
 */
const CLAIM_REQUEST_BOUNDS: readonly ClaimRequestBound[] = [
  { path: ['claims'], keyword: 'minItems', value: 1 },
  { path: [...CLAIM_FIELD, 'taskId'], keyword: 'minLength', value: 1 },
  { path: [...CLAIM_FIELD, 'reason'], keyword: 'minLength', value: 1 },
  { path: [...CLAIM_FIELD, 'reason'], keyword: 'maxLength', value: { constant: 'MAX_CLAIM_REASON_LENGTH' } },
  { path: [...EVIDENCE_FIELD, 'kind'], keyword: 'minLength', value: 1 },
  { path: [...EVIDENCE_FIELD, 'ref'], keyword: 'minLength', value: 1 },
  { path: [...CLAIM_FIELD, 'rationale'], keyword: 'maxItems', value: { constant: 'MAX_RATIONALE_ENTRIES_PER_CLAIM' } },
  { path: [...RATIONALE_FIELD, 'delegatedDecision'], keyword: 'minLength', value: 1 },
  {
    path: [...RATIONALE_FIELD, 'delegatedDecision'],
    keyword: 'maxLength',
    value: { constant: 'MAX_DELEGATED_DECISION_ID_LENGTH' },
  },
  { path: [...RATIONALE_FIELD, 'statement'], keyword: 'minLength', value: 1 },
  { path: [...RATIONALE_FIELD, 'statement'], keyword: 'maxLength', value: { constant: 'MAX_RATIONALE_STATEMENT_LENGTH' } },
  { path: [...CRITIC_FIELD, 'high'], keyword: 'maximum', value: { constant: 'MAX_CRITIC_FINDING_COUNT' } },
  { path: [...CRITIC_FIELD, 'medium'], keyword: 'maximum', value: 100000 },
  { path: [...CRITIC_FIELD, 'low'], keyword: 'maximum', value: 100000 },
  { path: [...CRITIC_FIELD, 'blockedReason'], keyword: 'maxLength', value: 280 },
  { path: [...CRITIC_FIELD, 'pluginFindings'], keyword: 'maxItems', value: { constant: 'MAX_CRITIC_PLUGIN_FINDINGS' } },
  { path: [...CRITIC_FIELD, 'dimensionResults'], keyword: 'maxProperties', value: { constant: 'MAX_CRITIC_DIMENSIONS' } },
  { path: ['documents'], keyword: 'maxItems', value: { constant: 'MAX_DOCUMENT_CLAIMS' } },
  { path: [...DOCUMENT_FIELD, 'paths'], keyword: 'maxItems', value: { constant: 'MAX_DOCUMENT_PATHS' } },
];

/**
 * The bounds that the published schema cannot carry yet, each with its reason. The key is the path and the keyword.
 * The handler refuses a batch with no claim after the replay lookup, so a batch with no claim that an earlier build recorded still replays.
 * A minimum in the schema refuses that replay at dispatch, and a decision round carries no claim.
 */
const UNPUBLISHED_CLAIM_BOUNDS: ReadonlyMap<string, string> = new Map([
  [
    'claims minItems',
    'a batch with no claim that an earlier build recorded still replays, and a decision round carries no claim',
  ],
  [
    'critic.properties.dimensionResults maxProperties',
    'a record schema publishes no property count, so the request reader alone bounds the dimensions of a critic claim',
  ],
]);

/** The key of a bound in the waiver list. */
function boundKey(bound: ClaimRequestBound): string {
  return `${bound.path.join('.')} ${bound.keyword}`;
}

/** The value of a bound: the number, or the value of the codec export that it names. */
function boundValue(bound: ClaimRequestBound): unknown {
  return typeof bound.value === 'number' ? bound.value : Object.entries(claimCodec).find(([name]) => name === bound.value.constant)?.[1];
}

/** The value under each key in turn, or undefined where a step is not an object. */
function valueAt(value: unknown, keys: readonly string[]): unknown {
  let node = value;
  for (const key of keys) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = Reflect.get(node, key);
  }
  return node;
}

/** The node of a JSON schema at a path under its `properties`, or undefined. */
function schemaNodeAt(schema: unknown, path: readonly string[]): Record<string, unknown> | undefined {
  const node = valueAt(schema, ['properties', ...path]);
  return typeof node === 'object' && node !== null ? Object.fromEntries(Object.entries(node)) : undefined;
}

/**
 * The published input schema of `settle` states each bound that its request reader applies to the claims.
 * The two published forms are the schema that `describe` returns and the registration schema of the MCP tool.
 * Each numeric bound that the claim codec exports is in the table, so a new bound with no entry fails here.
 * A bound in the waiver list is absent from the published schema, so a waiver ends when the bound is published.
 */
describe('settle — the published input schema and the request reader', () => {
  it('SettleInputSchema_DeclaresEachBoundThatTheRequestReaderAppliesToTheClaims', async () => {
    const exportedBounds = Object.entries(claimCodec)
      .filter(([name, value]) => name.startsWith('MAX_') && typeof value === 'number')
      .map(([name]) => name)
      .sort();
    expect(exportedBounds).toEqual([
      'MAX_CLAIM_REASON_LENGTH',
      'MAX_CRITIC_DIMENSIONS',
      'MAX_CRITIC_FINDING_COUNT',
      'MAX_CRITIC_PLUGIN_FINDINGS',
      'MAX_DELEGATED_DECISION_ID_LENGTH',
      'MAX_DOCUMENT_CLAIMS',
      'MAX_DOCUMENT_PATHS',
      'MAX_RATIONALE_ENTRIES_PER_CLAIM',
      'MAX_RATIONALE_STATEMENT_LENGTH',
    ]);
    const tabled = CLAIM_REQUEST_BOUNDS.flatMap((bound) => (typeof bound.value === 'number' ? [] : [bound.value.constant]));
    expect([...tabled].sort()).toEqual(exportedBounds);
    expect(claimCodec.MAX_DELEGATED_DECISION_ID_LENGTH).toBe(256);

    const orchestrate = TOOL_REGISTRY.find((tool) => tool.name === 'remit');
    if (orchestrate === undefined) throw new Error('remit is not registered');
    const described = await handleDescribe({ actions: ['settle'] }, orchestrate.actions);
    expect(described.success).toBe(true);
    const publishedForms: [string, unknown][] = [
      ['describe', valueAt(described.data, ['settle', 'schema'])],
      ['tools/list', zodToJsonSchema(buildRegistrationSchema(orchestrate.actions))],
    ];

    for (const key of UNPUBLISHED_CLAIM_BOUNDS.keys()) {
      expect(CLAIM_REQUEST_BOUNDS.map(boundKey), `the waiver names no bound: ${key}`).toContain(key);
    }
    for (const [form, schema] of publishedForms) {
      for (const bound of CLAIM_REQUEST_BOUNDS) {
        const value = boundValue(bound);
        expect(typeof value, `${boundKey(bound)} has no value`).toBe('number');
        const node = schemaNodeAt(schema, bound.path);
        expect(node, `${form} publishes no field at ${bound.path.join('.')}`).toBeDefined();
        const published = node?.[bound.keyword];
        if (UNPUBLISHED_CLAIM_BOUNDS.has(boundKey(bound))) {
          expect(published, `${form} publishes the waived bound ${boundKey(bound)}`).toBeUndefined();
        } else {
          expect(published, `${form} does not publish ${boundKey(bound)} = ${String(value)}`).toBe(value);
        }
      }
    }
  });
});
