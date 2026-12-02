// Runbook definitions must agree with the tool-action registry and the event emission registry.
//
// The last suite compares `runbook.autoEmits` with the emissions that the registry declares for
// the steps. `registry.ts` reaches `definitions.ts` in the static import graph, so the two sides
// are one authority, not two independent oracles. Thus the two direction checks test one element
// at a time for membership. They do not compare two full sets.
//
// The suite proves that the two declarations agree. It cannot prove that the registry is correct
// about the events that a tool emits.
import { describe, it, expect } from 'vitest';
import { zodToJsonSchema } from '../../../src/utils/json-schema.js';
import { ALL_RUNBOOKS, CRITIC_STAGE, TASK_COMPLETION, TASK_FIX } from '../../../src/runbooks/definitions.js';
import { contractEmissionsOf, findStepOrAction, getFullRegistry, INTERNAL_STEP_TOOL, isInternalStep, withInternalSteps } from '../../../src/registry.js';
import { EVENT_EMISSION_REGISTRY } from '../../../src/events/schemas.js';
import type { RunbookDefinition } from '../../../src/runbooks/types.js';

/**
 * The emission edges that a derivation reads.
 *
 * `'unconditional'` holds the edges that always fire. A runbook must declare these, because an
 * agent reads `autoEmits` to know that it need not append the record.
 * `'every'` adds the conditional edges, which a runbook can declare but does not owe. For
 * example, `workflow.fix-cycle` fires only when a workflow enters a phase again.
 */
type EmissionSubject = 'unconditional' | 'every';

/**
 * The events that the steps of a runbook cause, read from the registry. No production module
 * needs this derivation, so it stays in this file.
 *
 * Native steps and decision steps make no MCP call, so they emit nothing. The function throws
 * when a step does not resolve in the registry. A silent skip gives an empty set, and an empty
 * set agrees with an empty declaration.
 */
function stepDerivedAutoEmits(
  runbook: RunbookDefinition,
  subject: EmissionSubject,
): readonly string[] {
  const events = new Set<string>();
  for (const step of runbook.steps) {
    if (step.tool.startsWith('native:') || step.tool === 'none') continue;
    const action = findStepOrAction(step.tool, step.action);
    if (action === undefined) {
      throw new Error(
        `Runbook '${runbook.id}' step references ${step.tool}.${step.action}, which does not ` +
          'resolve in the registry — the derived emission set would silently be empty.',
      );
    }
    const emissions = contractEmissionsOf(action);
    if (emissions.length === 0) continue;
    for (const emission of emissions) {
      if (subject === 'unconditional' && emission.condition !== 'always') continue;
      events.add(emission.event);
    }
  }
  return [...events].sort();
}

/** A `native:` step and a `none` step are not MCP tool calls, so the registry checks skip them. */
describe('Runbook drift detection', () => {
  it('RunbookDrift_EveryStepReferencesValidRegistryAction', () => {
    for (const runbook of ALL_RUNBOOKS) {
      for (const step of runbook.steps) {
        if (step.tool.startsWith('native:')) continue;
        if (step.tool === 'none') continue;

        const action = findStepOrAction(step.tool, step.action);
        expect(
          action,
          `Runbook '${runbook.id}' step references ${step.tool}.${step.action} which is not in the registry`,
        ).toBeDefined();
      }
    }
  });

  /**
   * `RunbookDrift_EveryStepReferencesValidRegistryAction` covers a step that does not resolve, so
   * this test skips such a step. The composite router fills the `action` field, so the test
   * does not require coverage for that field.
   */
  it('RunbookDrift_TemplateVarsCoverRequiredParams', () => {
    for (const runbook of ALL_RUNBOOKS) {
      for (const step of runbook.steps) {
        if (step.tool.startsWith('native:')) continue;
        if (step.tool === 'none') continue;

        const action = findStepOrAction(step.tool, step.action);
        if (!action) continue;

        const jsonSchema = zodToJsonSchema(action.schema) as {
          required?: string[];
        };
        const required = jsonSchema.required ?? [];

        for (const field of required) {
          if (field === 'action') continue;

          const covered =
            runbook.templateVars.includes(field) ||
            (step.params != null && field in step.params);
          expect(
            covered,
            `Runbook '${runbook.id}' missing coverage for required field '${field}' ` +
            `in ${step.tool}.${step.action} — add to templateVars or step.params`,
          ).toBe(true);
        }
      }
    }
  });

  /**
   * Each blocking gate is an internal step of settle, so the loop reads the registry with the internal steps added.
   * The critic stage compiles through its own reader, so its steps count beside the segment runbooks.
   */
  it('RunbookDrift_EveryBlockingGateAppearsInRunbook', () => {
    const blockingGateActions: Array<{ tool: string; action: string }> = [];
    for (const tool of withInternalSteps(getFullRegistry())) {
      for (const action of tool.actions) {
        if (action.gate?.blocking === true) {
          const owner = isInternalStep(action.name) ? INTERNAL_STEP_TOOL : tool.name;
          blockingGateActions.push({ tool: owner, action: action.name });
        }
      }
    }

    expect(blockingGateActions.length).toBeGreaterThan(0);

    const runbookStepPairs = new Set<string>();
    for (const runbook of [...ALL_RUNBOOKS, CRITIC_STAGE]) {
      for (const step of runbook.steps) {
        runbookStepPairs.add(`${step.tool}.${step.action}`);
      }
    }

    for (const gateAction of blockingGateActions) {
      const key = `${gateAction.tool}.${gateAction.action}`;
      expect(
        runbookStepPairs.has(key),
        `Blocking gate action '${key}' should appear in at least one runbook`,
      ).toBe(true);
    }
  });

  it('RunbookDrift_AutoEmitsMatchEventEmissionRegistry', () => {
    const validEventNames = new Set(Object.keys(EVENT_EMISSION_REGISTRY));

    for (const runbook of ALL_RUNBOOKS) {
      for (const eventName of runbook.autoEmits) {
        expect(
          validEventNames.has(eventName),
          `Runbook '${runbook.id}' autoEmits '${eventName}' which is not in the EVENT_EMISSION_REGISTRY`,
        ).toBe(true);

        const source = EVENT_EMISSION_REGISTRY[eventName as keyof typeof EVENT_EMISSION_REGISTRY];
        expect(
          source,
          `Runbook '${runbook.id}' autoEmits '${eventName}' but its source is '${source}', expected 'auto'`,
        ).toBe('auto');
      }
    }
  });

  it('RunbookDrift_RunbookIdsAreUnique', () => {
    const ids = ALL_RUNBOOKS.map(r => r.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });
});

/**
 * Throws when the runbook declares an event that no step can emit. It throws and does not call
 * `expect`, so a test can run it on a runbook that must fail.
 */
function assertNothingDeclaredThatNoStepEmits(runbook: RunbookDefinition): void {
  const derived = new Set(stepDerivedAutoEmits(runbook, 'every'));
  for (const event of runbook.autoEmits) {
    if (!derived.has(event)) {
      throw new Error(
        `Runbook '${runbook.id}' declares autoEmits '${event}' that no step produces. An agent ` +
          'reads autoEmits to decide it need not append the record itself, so a phantom entry ' +
          'means the record is never written and nobody is told.',
      );
    }
  }
}

/** Throws when a step always emits an event that the runbook does not declare. */
function assertNothingEmittedThatIsNotDeclared(runbook: RunbookDefinition): void {
  const declared = new Set(runbook.autoEmits);
  for (const event of stepDerivedAutoEmits(runbook, 'unconditional')) {
    if (!declared.has(event)) {
      throw new Error(
        `Runbook '${runbook.id}' steps emit '${event}' which it does not declare in autoEmits.`,
      );
    }
  }
}

/**
 * `RunbookDrift_AutoEmitsMatchEventEmissionRegistry` proves only that each declared name is a
 * registered `'auto'` event. This suite also compares the declaration with the events that the
 * steps of the runbook cause, in the two directions.
 */
describe('Runbook autoEmits ⇄ step-derived emissions (bijection)', () => {
  /**
   * No runbook declares an event that its steps cannot emit. The fixture is `TASK_COMPLETION`
   * with one added event that no step emits. The assertion rejects the fixture, which proves
   * that the assertion can fail.
   */
  it('RunbookAutoEmits_EventDeclaredButNoStepEmits_FailsBijection', () => {
    for (const runbook of ALL_RUNBOOKS) {
      expect(() => assertNothingDeclaredThatNoStepEmits(runbook)).not.toThrow();
    }

    const phantomDeclarer: RunbookDefinition = {
      ...TASK_COMPLETION,
      autoEmits: [...TASK_COMPLETION.autoEmits, 'workflow.transition'],
    };
    expect(new Set(stepDerivedAutoEmits(phantomDeclarer, 'every')).has('workflow.transition')).toBe(
      false,
    );
    expect(() => assertNothingDeclaredThatNoStepEmits(phantomDeclarer)).toThrow(
      /declares autoEmits 'workflow\.transition'/,
    );
  });

  /**
   * If a runbook does not declare an emission, the agent appends a second record.
   *
   * A fixture with one `doctor` step proves that the condition filter does the work. The registry
   * declares `diagnostic.executed` as conditional for `doctor`, and the fixture does not declare
   * that event. The `'every'` subject reports the event, and `'unconditional'` does not.
   */
  it('RunbookAutoEmits_StepEmitsButNotDeclared_FailsBijection', () => {
    for (const runbook of ALL_RUNBOOKS) {
      expect(() => assertNothingEmittedThatIsNotDeclared(runbook)).not.toThrow();
    }

    const underDeclarer: RunbookDefinition = { ...TASK_COMPLETION, autoEmits: [] };
    expect(stepDerivedAutoEmits(underDeclarer, 'unconditional').length).toBeGreaterThan(0);
    expect(() => assertNothingEmittedThatIsNotDeclared(underDeclarer)).toThrow(
      /which it does not declare in autoEmits/,
    );

    const conditionalUnderDeclarer: RunbookDefinition = {
      ...TASK_FIX,
      id: 'conditional-fixture',
      steps: [{ tool: 'remit_orchestrate', action: 'doctor', onFail: 'stop' }],
      autoEmits: [],
    };
    expect(stepDerivedAutoEmits(conditionalUnderDeclarer, 'every')).toContain('diagnostic.executed');
    expect(stepDerivedAutoEmits(conditionalUnderDeclarer, 'unconditional')).toEqual([]);
  });

  /**
   * A derivation that returns no event passes the check for undeclared emissions with no
   * evidence. Thus each segment runbook must derive emissions, and a fixture of native steps only
   * must derive none. For `TASK_COMPLETION` the derived count equals the declared count, so a
   * derivation that returns every event also fails.
   */
  it('RunbookAutoEmits_DerivationHasANonEmptySubject', () => {
    const emitting = ALL_RUNBOOKS.filter((r) => stepDerivedAutoEmits(r, 'unconditional').length > 0);
    expect(emitting.length).toBe(ALL_RUNBOOKS.length);
    const nativeOnly: RunbookDefinition = { ...TASK_FIX, steps: TASK_FIX.steps.filter((step) => step.tool.startsWith('native:')) };
    expect(nativeOnly.steps.length).toBeGreaterThan(0);
    expect(stepDerivedAutoEmits(nativeOnly, 'unconditional')).toEqual([]);

    const derived = stepDerivedAutoEmits(TASK_COMPLETION, 'unconditional');
    expect(derived.length).toBe(TASK_COMPLETION.autoEmits.length);
    expect(derived.length).toBeGreaterThan(1);
  });
});
