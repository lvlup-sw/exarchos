/**
 * The verb router. It routes the `action` field to the matching handler.
 */

import { canonicalJson } from '../contract/request-context.js';
import { TaskVerificationCoordinateSchema } from '../contract/capsule/remit-capsule.js';
import { type ToolResult } from '../format.js';
import type { DispatchContext } from '../dispatch/core/dispatch.js';
import type { EventType } from '../events/schemas.js';
import type { EventStore } from '../events/store.js';
import { handleUnifiedDescribe } from '../describe/handler.js';
import { getActions, INTERNAL_STEPS, isInternalStep, type ToolAction } from '../registry.js';
import { handleFeedback } from '../workflow/feedback.js';
import { handleViewExport } from '../projections/views/lifecycle/export.js';
import { handleViewInspect } from '../projections/views/lifecycle/inspect.js';
import { envelopeWrap } from '../envelope-wrap.js';
import { orchestrateLogger } from '../logger.js';

const orchestrateActions = getActions();

import { handleContractDrift } from './gates/contract-drift-handler.js';
import { handleMockBoundary } from './gates/mock-boundary-handler.js';
import { handleStaticAnalysis } from './gates/static-analysis.js';
import { handleCheckIntegrationSuite } from './gates/check-integration-suite.js';
import { handleSecurityScan } from './gates/security-scan.js';
import { handleReviewVerdict } from './review/review-verdict.js';
import { handleCheckInvariantConformance } from './gates/check-invariant-conformance.js';
import { handleDoctor } from './doctor/index.js';
import { handleOnboard, onboardSurfaceForCaller } from './onboard/index.js';
import { withGateSeverity, type GateSeverityDescriptor } from './gates/gate-severity.js';
import { resolveWorkflowState } from './resolve-state.js';
import { TASK_COMPLETION } from '../runbooks/definitions.js';
import { productionExecuteDeps, derivedLeafOperationId } from './execute/executor.js';
import { handleTaskComplete } from './tasks/tools.js';
import { handlePrepare } from './prepare/handler.js';
import { handleReadPreparedCapsule } from './prepare/read-prepared-capsule.js';
import { handleSettle } from './settle/handler.js';

type ActionHandler = (args: Record<string, unknown>, stateDir: string, ctx?: DispatchContext) => Promise<ToolResult>;

/**
 * The private terms of the retired verifier host. No handler reads them, and an adapter removes a caller copy from the args.
 * An old caller can still send them, so the removal keeps each handler call unchanged.
 */
const RETIRED_VERIFIER_TERMS: readonly string[] = ['verificationHost', 'hostAdequacy', 'hostCheck'];

/** The args without a caller copy of the retired verifier terms. */
function withoutPrivateTerms(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([key]) => !RETIRED_VERIFIER_TERMS.includes(key)));
}

/** The handler `inner` with a caller copy of the retired verifier terms removed from the args. */
function privateTermsRemoved(inner: ActionHandler): ActionHandler {
  return (args, stateDir, ctx) => inner(withoutPrivateTerms(args), stateDir, ctx);
}

/**
 * Wraps a typed handler of shape `(args, stateDir, eventStore)`, the usual shape for a handler that appends events.
 * It passes `ctx.eventStore` as the third argument, so the handler gets the store from the dispatch context and not from a module-global registry.
 * It throws when the context has no event store. A handler with a fourth parameter of its own keeps its three-argument call.
 */
function adaptWithEventStore<T>(
  handler: (args: T, stateDir: string, eventStore: EventStore) => Promise<ToolResult>,
): ActionHandler {
  return async (args, stateDir, ctx) => {
    if (!ctx?.eventStore) {
      throw new Error(
        `${handler.name}: ctx.eventStore required (handler dispatched without DispatchContext)`,
      );
    }
    return handler(args as unknown as T, stateDir, ctx.eventStore);
  };
}

/**
 * Like {@link adaptWithEventStore}, but it also copies `ctx.projectConfig` into the handler args.
 * An explicit `projectConfig` in the args, such as from a test, wins.
 * It serves a handler that needs both the event store and the resolved config, such as the review verdict step.
 */
function adaptWithEventStoreAndConfig<T>(
  handler: (args: T, stateDir: string, eventStore: EventStore) => Promise<ToolResult>,
): ActionHandler {
  return async (args, stateDir, ctx) => {
    if (!ctx?.eventStore) {
      throw new Error(
        `${handler.name}: ctx.eventStore required (handler dispatched without DispatchContext)`,
      );
    }
    const enrichedArgs =
      ctx.projectConfig !== undefined &&
      (args as { projectConfig?: unknown }).projectConfig === undefined
        ? { ...args, projectConfig: ctx.projectConfig }
        : args;
    return handler(enrichedArgs as unknown as T, stateDir, ctx.eventStore);
  };
}

/**
 * Resolves the workflow type of a feature from the event store, through `resolveWorkflowState`.
 * It returns `'feature'` when `featureId` or the type is absent, or the state does not resolve. `check-invariant-conformance` uses the same default.
 */
async function resolveWorkflowTypeForGate(
  featureId: string | undefined,
  eventStore: EventStore,
): Promise<string> {
  if (!featureId) return 'feature';
  try {
    const resolved = await resolveWorkflowState({ featureId, eventStore });
    if ('error' in resolved) return 'feature';
    const wt = (resolved.state as { workflowType?: unknown }).workflowType;
    return typeof wt === 'string' && wt.length > 0 ? wt : 'feature';
  } catch {
    return 'feature';
  }
}

/** Refuses unbound or mismatched coordinate inputs before provider effects. */
function coordinateRefusal(args: Record<string, unknown>, ctx: DispatchContext | undefined, coordinateAware: boolean): ToolResult | undefined {
  const supplied = args.coordinate;
  const trusted = ctx?.verificationInput;
  if (supplied !== undefined || (coordinateAware && trusted !== undefined)) {
    const parsed = TaskVerificationCoordinateSchema.safeParse(supplied);
    if (!coordinateAware || trusted === undefined || !parsed.success
      || trusted.segmentOperationId.length === 0
      || parsed.data.taskId !== args.taskId || parsed.data.capsule.workflowId !== args.featureId
      || canonicalJson(parsed.data) !== canonicalJson(trusted.coordinate)) {
      return { success: false, error: { code: 'TASK_COORDINATE_REFUSED', message: 'The leaf coordinate requires matching bound segment authority.' } };
    }
  }
  return undefined;
}

/**
 * Adapter for a verification-ladder gate. It copies `ctx.projectConfig` into the args when the args carry none.
 * The self-skip routing of the handler thus reads the dispatch config. An explicit `projectConfig` in the args, such as from a test, wins.
 * The severity wrapper of the action table applies the severity and the IMPLEMENT-phase audit mode, so this adapter does not.
 *
 * `verificationProfile` comes only from the context. The adapter removes a value that the args carry, so a wire caller cannot pin a profile.
 * The adapter removes a caller copy of the retired verifier terms `hostAdequacy`, `hostCheck` and `verificationHost` from the args.
 * A check gate and the adequacy gate run in the local approved-check executor.
 * The adapter has two parameters, so the envelope rule resolves the handler of a call with a literal Boolean option.
 *
 * @internal Exported so that a test can call the adapter with a gate of its own.
 */
export function adaptLadderGate<T>(
  handler: (args: T, stateDir: string, eventStore: EventStore) => Promise<ToolResult>,
  coordinateAware = false,
): ActionHandler {
  return async (args, stateDir, ctx) => {
    if (!ctx?.eventStore) {
      throw new Error(
        `${handler.name}: ctx.eventStore required (handler dispatched without DispatchContext)`,
      );
    }
    const refusal = coordinateRefusal(args, ctx, coordinateAware);
    if (refusal !== undefined) return refusal;
    const enrichedArgs =
      ctx.projectConfig !== undefined &&
      (args as { projectConfig?: unknown }).projectConfig === undefined
        ? { ...(args as Record<string, unknown>), projectConfig: ctx.projectConfig }
        : args;
    const { verificationProfile: _carried, hostAdequacy: _host, hostCheck: _check, verificationHost: _verifier, ...unprofiledArgs } = enrichedArgs;
    const gateArgs =
      ctx.verificationProfile === undefined
        ? unprofiledArgs
        : { ...unprofiledArgs, verificationProfile: ctx.verificationProfile };
    const selectedArgs = coordinateAware && ctx.verificationInput !== undefined
      ? { ...gateArgs, coordinate: ctx.verificationInput.coordinate } : gateArgs;
    return handler(selectedArgs as unknown as T, stateDir, ctx.eventStore);
  };
}

/**
 * The workflow type of one gate call, for the severity wrapper. It reads `featureId` from the args.
 * A call with no event store in its context gets `'feature'`, the default of {@link resolveWorkflowTypeForGate}.
 */
async function workflowTypeOfCall(
  args: Readonly<Record<string, unknown>>,
  ctx: DispatchContext | undefined,
): Promise<string> {
  const featureId = typeof args.featureId === 'string' ? args.featureId : undefined;
  return ctx?.eventStore === undefined ? 'feature' : resolveWorkflowTypeForGate(featureId, ctx.eventStore);
}

/** The event of the gate signal row. */
const GATE_SIGNAL_EVENT = 'gate.executed' satisfies EventType;

/** True when the action contract declares an `always` row of the gate signal. */
function declaresGateSignal(contract: ToolAction['actionContract']): boolean {
  const ensures = contract?.ensures;
  if (ensures === undefined || ensures.kind !== 'declared') return false;
  return ensures.values.some(
    (postcondition) =>
      postcondition.source === 'event-append' &&
      postcondition.when === 'always' &&
      postcondition.event === GATE_SIGNAL_EVENT,
  );
}

/**
 * Wraps the handler of each gate action in the severity wrapper. A gate action is an action or an internal step whose declaration has `gate` metadata.
 * The builder reads the gate name, the dimension and the declared gate signal from that registration, and gives them to the wrapper.
 * Each other entry stays as it is.
 */
function withSeverityOfEachGate(
  table: Readonly<Record<string, ActionHandler>>,
): Readonly<Record<string, ActionHandler>> {
  const gateActions = new Map<string, GateSeverityDescriptor>();
  for (const action of [...orchestrateActions, ...INTERNAL_STEPS]) {
    if (action.gate === undefined) continue;
    gateActions.set(action.name, {
      name: action.name,
      dimension: action.gate.dimension ?? '',
      signal: declaresGateSignal(action.actionContract),
    });
  }
  return Object.fromEntries(
    Object.entries(table).map(([name, handler]): [string, ActionHandler] => {
      const gate = gateActions.get(name);
      return [name, gate === undefined ? handler : withGateSeverity(gate, handler, workflowTypeOfCall)];
    }),
  );
}

/**
 * The tool that owns `ACTION_HANDLERS`.
 * The executor uses it to refuse a leaf whose tool differs from this owner.
 */
const ACTION_HANDLERS_TOOL = 'verb';

/**
 * The routing table and the segment table. The bounded action executor calls a compiled leaf through the same entry that this composite routes to.
 * A second copy of the mapping can drift from the registry, so this table is the only copy.
 * The executor gets the table as an argument from the `settle` entry and does not import it, so the modules form no runtime import cycle.
 *
 * It also holds the handlers of the internal steps, which settle runs as leaves. Dispatch validates each action against the registry, and the adapters refuse a retired name first.
 * So only an in-process caller of this router reaches an internal step.
 *
 * The statement after the literal replaces each gate entry with the handler that the severity wrapper returns.
 * Thus a direct call and a compiled leaf get one severity. The literal keeps its typed form, because the route scanner and the handler-throw rule read it.
 */
export const ACTION_HANDLERS: Readonly<Record<string, ActionHandler>> = {
  task_complete: async (args, stateDir, ctx) => {
    if (ctx === undefined) throw new Error('Task completion requires dispatch context');
    const refusal = coordinateRefusal(args, ctx, true);
    if (refusal !== undefined) return refusal;
    const trusted = ctx.verificationInput;
    if (trusted === undefined) {
      const observer = ctx.treeObserver;
      return privateTermsRemoved(adaptWithEventStore((typedArgs: Parameters<typeof handleTaskComplete>[0], dir, store) =>
        observer === undefined ? handleTaskComplete(typedArgs, dir, store) : handleTaskComplete(typedArgs, dir, store, observer)))(args, stateDir, ctx);
    }
    const staticSteps = TASK_COMPLETION.steps.flatMap((step, index) => step.action === 'check_static_analysis' ? [index] : []);
    const staticIndex = staticSteps[0];
    if (staticSteps.length !== 1 || staticIndex === undefined
      || (args.streamId ?? args.featureId) !== trusted.coordinate.capsule.workflowId) {
      return { success: false, error: { code: 'TASK_COORDINATE_REFUSED', message: 'Completion requires one selected static leaf and the bound stream.' } };
    }
    const authority = { ...trusted, staticOperationId: derivedLeafOperationId(trusted.segmentOperationId, staticIndex, 'check_static_analysis') };
    return adaptWithEventStore((typedArgs: Parameters<typeof handleTaskComplete>[0], dir, store) =>
      handleTaskComplete(typedArgs, dir, store, ctx.treeObserver, authority))(args, stateDir, ctx);
  },
  /** Verification-ladder gate. {@link adaptLadderGate} copies the dispatch config into the args, and the severity wrapper applies the severity. */
  check_contract_drift: adaptLadderGate(handleContractDrift, true),
  check_mock_boundary: adaptLadderGate(handleMockBoundary, true),
  check_static_analysis: adaptLadderGate(handleStaticAnalysis, true),
  check_integration_suite: adaptLadderGate(handleCheckIntegrationSuite, true),
  check_security_scan: adaptWithEventStore(handleSecurityScan),
  check_review_verdict: adaptWithEventStoreAndConfig(handleReviewVerdict),
  check_invariant_conformance: adaptWithEventStore(handleCheckInvariantConformance),
  /**
   * The settlement endpoint. It needs a real `DispatchContext`, because it reads the operation claim and commits through the store.
   * A settled batch runs the task-completion segment of each accepted task through the executor, so the entry also hands in the table.
   */
  settle: async (args, stateDir, ctx) => {
    if (!ctx) throw new Error('DispatchContext required for settle');
    return handleSettle(args, stateDir, ctx, {
      execute: productionExecuteDeps(ACTION_HANDLERS, ACTION_HANDLERS_TOOL),
    });
  },
  read_prepared_capsule: async (args, stateDir, ctx) => {
    if (!ctx) throw new Error('DispatchContext required for read_prepared_capsule');
    return handleReadPreparedCapsule(args, stateDir, ctx, ctx.preparedDetailWarnings);
  },
  /** The compilation endpoint, the pair of `settle`. It reads the workflow and commits through the store, so it needs the real context. */
  prepare: async (args, stateDir, ctx) => {
    if (!ctx) throw new Error('DispatchContext required for prepare');
    return handlePrepare(args, stateDir, ctx);
  },
};

Object.assign(ACTION_HANDLERS, withSeverityOfEachGate(ACTION_HANDLERS));

/** Exported for sync test — ensures registry.ts stays in sync with handler keys. */
export const ACTION_HANDLER_KEYS: readonly string[] = Object.keys(ACTION_HANDLERS);

/**
 * Routes the `action` field to its handler and strips `action` from the forwarded args.
 * It wraps a handler result in the response envelope through `envelopeWrap`. Sub-handlers return a raw `ToolResult` for internal callers.
 *
 * Some actions have their own branch, because they need the full `DispatchContext`, the action list, or no `stateDir`.
 * A branch action needs both a registry entry and a branch here. Without the branch, it returns `UNKNOWN_ACTION`.
 *
 * The `no-handler-throw` rule reads these `if (action === '<verb>')` branches to find the handlers that are not in `ACTION_HANDLERS`.
 * It reports a branch shape that it cannot read.
 * The router does not refuse a projection-derived verb on a `projection.degraded` marker. Such a verb folds a lagging projection forward before it answers.
 */
export async function handleOrchestrate(
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const startedAt = Date.now();
  const { stateDir } = ctx;
  const { action, ...rest } = args;

  if (action === 'describe') {
    return envelopeWrap(
      await handleUnifiedDescribe(rest, getActions(), ctx.projectConfig),
      startedAt,
    );
  }

  if (action === 'feedback') {
    return envelopeWrap(await handleFeedback(rest as Parameters<typeof handleFeedback>[0], stateDir, ctx.eventStore), startedAt);
  }

  if (action === 'inspect') {
    return envelopeWrap(await handleViewInspect(rest, ctx), startedAt);
  }

  if (action === 'export') {
    return envelopeWrap(await handleViewExport(rest, ctx), startedAt);
  }

  if (action === 'doctor') {
    return envelopeWrap(await handleDoctor(rest as Parameters<typeof handleDoctor>[0], ctx), startedAt);
  }

  if (action === 'onboard') {
    const onboardArgs = {
      ...(rest as Parameters<typeof handleOnboard>[0]),
      surface: onboardSurfaceForCaller(ctx),
    };
    return envelopeWrap(await handleOnboard(onboardArgs, ctx), startedAt);
  }

  const handler = typeof action === 'string' ? ACTION_HANDLERS[action] : undefined;
  if (!handler) {
    return {
      success: false,
      error: {
        code: 'UNKNOWN_ACTION',
        message: `Unknown orchestrate action '${String(action)}'. Valid actions: ${Object.keys(ACTION_HANDLERS).filter((name) => !isInternalStep(name)).join(', ')}, describe, doctor, onboard`,
      },
    };
  }

  return envelopeWrap(await handler(rest as Record<string, unknown>, stateDir, ctx), startedAt);
}
