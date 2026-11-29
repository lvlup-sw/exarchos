import { zodToJsonSchema } from '../utils/json-schema.js';
import type { ToolResult } from '../format.js';
import { findStepOrAction } from '../registry.js';
import { ALL_RUNBOOKS, TASK_COMPLETION, TASK_FIX } from './definitions.js';
import type { ResolvedRunbookStep, RunbookDefinition, RunbookStep } from './types.js';

const settleTask: RunbookStep = {
  tool: 'exarchos_orchestrate',
  action: 'settle',
  onFail: 'stop',
  params: { capsuleVersion: '<capsuleVersion>', batchId: '<batchId>', claims: '<claims>', streamId: '<streamId>' },
  note: 'Submit the completed task claim to settle. Use the prepared capsule and a new batch ID for a correction. Check the receipt for the task outcome.',
};
const settlementVars = ['capsuleVersion', 'batchId', 'claims'];
const settlementEvents = ['execution.settled'];

/** Render the two task runbooks as public calls while the compiler keeps its internal verification leaves. */
const PUBLIC_RUNBOOKS: readonly RunbookDefinition[] = ALL_RUNBOOKS.map((runbook) => {
  if (runbook === TASK_COMPLETION) {
    return { ...runbook, steps: [settleTask], templateVars: [...settlementVars, 'streamId'], autoEmits: settlementEvents };
  }
  if (runbook === TASK_FIX) {
    const dispatch = runbook.steps.filter((step) => step.tool === 'native:Task');
    return {
      ...runbook,
      steps: [...dispatch, settleTask],
      templateVars: [...runbook.templateVars, ...settlementVars],
      autoEmits: settlementEvents,
    };
  }
  return runbook;
});

interface RunbookArgs {
  readonly phase?: string;
  readonly id?: string;
}

/**
 * Handles the `runbook` action of `exarchos_orchestrate`. Without an `id`, it lists
 * `{ id, phase, description, stepCount }` for each runbook, filtered by `phase` when
 * given. With an `id`, it returns the runbook with each step schema resolved from the
 * registry at serve time.
 */
export async function handleRunbook(args: RunbookArgs): Promise<ToolResult> {
  if (!args.id) {
    let runbooks = PUBLIC_RUNBOOKS;
    if (args.phase) {
      runbooks = runbooks.filter(r => r.phase === args.phase);
    }

    return {
      success: true,
      data: runbooks.map(r => ({
        id: r.id,
        phase: r.phase,
        description: r.description,
        stepCount: r.steps.length,
      })),
    };
  }

  const runbook = PUBLIC_RUNBOOKS.find(r => r.id === args.id);
  if (!runbook) {
    return {
      success: false,
      error: {
        code: 'UNKNOWN_RUNBOOK',
        message: `Unknown runbook id: '${args.id}'`,
        validTargets: PUBLIC_RUNBOOKS.map(r => r.id),
      },
    };
  }

  const resolvedSteps: ResolvedRunbookStep[] = [];
  for (let index = 0; index < runbook.steps.length; index++) {
    const step = runbook.steps[index];
    if (step === undefined) continue;
    const isNative = step.tool.startsWith('native:');
    const isDecision = step.tool === 'none';

    let schema: unknown = null;
    let description: string | undefined;
    let gate: { readonly blocking: boolean; readonly dimension?: string } | null = null;

    if (!isNative && !isDecision) {
      const action = findStepOrAction(step.tool, step.action);
      if (action) {
        schema = zodToJsonSchema(action.schema);
        description = action.description;
        gate = action.gate ?? null;
      } else {
        return {
          success: false,
          error: {
            code: 'UNRESOLVED_STEP',
            message: `Step ${index + 1} references unregistered action '${step.action}' on tool '${step.tool}' in runbook '${runbook.id}'`,
          },
        };
      }
    }

    if (isDecision) {
      description = step.decide?.question;
    }

    const agentName = isNative
      ? (step.params as Record<string, unknown> | undefined)?.agent
      : undefined;

    resolvedSteps.push({
      seq: index + 1,
      tool: step.tool,
      action: step.action,
      onFail: step.onFail,
      ...(step.params !== undefined ? { params: step.params } : {}),
      ...(step.note !== undefined ? { note: step.note } : {}),
      schema,
      description,
      gate,
      ...(typeof agentName === 'string'
        ? {
            platformHint: {
              claudeCode: `Uses native agent definition exarchos-${agentName}`,
              generic: `Call agent_spec("${agentName}") to get system prompt and tool restrictions`,
            },
          }
        : {}),
      ...(step.decide !== undefined ? { decide: step.decide } : {}),
    });
  }

  return {
    success: true,
    data: {
      id: runbook.id,
      phase: runbook.phase,
      description: runbook.description,
      templateVars: runbook.templateVars,
      autoEmits: runbook.autoEmits,
      steps: resolvedSteps,
    },
  };
}
