/**
 * The transport-agnostic dispatch core. The MCP and CLI adapters both route tool calls through
 * {@link dispatch}, so validation, the gates and the response-economy cap apply to both.
 * The composite handlers load through dynamic imports so each packaged call loads only its action graph.
 *
 * The response-economy seam and ActionId admission live in leaf modules, so their other callers
 * do not import this module. The economy no-bypass gate in `dispatch.economy-seam.ts` reads the
 * `coreHandler` sites in this file.
 *
 * The store-divergence checks run only for a state dir from the ambient cascade.
 * An explicit state dir is not ambiguous, and without this scope the result depends on the stores
 * in the user's home directory.
 */

import type { z } from 'zod';
import type { TaskVerificationCoordinateSchema } from '../../contract/capsule/remit-capsule.js';
import type { ToolResult } from '../../format.js';
import { logger } from '../../logger.js';
import type { EventStore } from '../../events/store.js';
import type { RemitConfig } from '../../config/define.js';
import type { ResolvedProjectConfig } from '../../config/resolve.js';
import type { ChannelEmitter } from '../../adapters/channel/emitter.js';
import type { CapabilityResolver } from '../../workflow/capabilities/resolver.js';
import type { StorageBackend } from '../../storage/backend.js';
import type { RootsClient } from '../../runtime/workspace/discovery.js';
import type { ElicitationClient } from '../elicitation-dispatch.js';
import { getActions, getFullRegistry, findActionInRegistry, findInternalStep, isInternalStep, type ToolAction } from '../../registry.js';
import { enforceResponseEconomy, ECONOMY_CARRIER_KEYS } from './response-economy.js';
export { enforceResponseEconomy, ECONOMY_CARRIER_KEYS };
import {
  formatValidationError,
  buildInvalidInput,
} from '../../adapters/cli/schema-to-flags.js';
import { runSessionMachineryConsumedInterceptor } from './interceptors/session-machinery.js';
import {
  describeEmissionIndeterminacy,
  emissionIndeterminacyBlocks,
  emissionIndeterminacyWarning,
  emissionViolationBlocks,
  EMISSION_INDETERMINATE_ERROR_CODE,
  isHandlerNoOpReply,
  observationStreamId,
  runEmissionVerifierInterceptor,
  verifierDeclaredEmissions,
} from './interceptors/emission-verifier.js';
import { evaluateInstallFreshness } from '../../install/freshness-gate.js';
import {
  mintDispatchContextFromRequest,
  runWithDispatchContext,
} from '../dispatch-context.js';
import {
  snapshotCallerAuthorization,
  type CallerIdentity,
} from '../caller-identity.js';
import {
  selectForwardedParameters,
  findIgnoredParameters,
  buildIgnoredParameterError,
} from '../undeclared-parameters.js';
import { applyInferredValues } from './inferred-values.js';
import path from 'node:path';
import {
  detectActiveStoreDivergence,
  describeStoreDivergence,
  resolveStateDir,
  toPosix,
  ALLOW_STORE_DIVERGENCE_ENV,
} from '../../utils/paths.js';
import type { TreeObserver } from '../../utils/git-tree.js';
import type { PinnedVerificationProfile } from '../../workflow/verification/profile.js';
import type { ActionContract, ActionPostcondition, DeclaredSet } from '../../registry/action-contract.js';
import { evaluateDispatchAdmission, readActionContract } from './dispatch-admission.js';
import {
  applicableEnsures,
  observeActionPostconditions,
  type ActionPostconditionObservation,
} from './action-postconditions.js';
import { evidenceArtifactResolver } from '../../workflow/admission/evidence-artifact.js';

export type CompositeHandler = (
  args: Record<string, unknown>,
  ctx: DispatchContext,
) => Promise<ToolResult>;

export interface DispatchContext {
  readonly stateDir: string;
  readonly eventStore: EventStore;
  readonly enableTelemetry: boolean;
  /** Dispatch supplies these warnings before the prepared-detail reader measures its full carrier. */
  readonly preparedDetailWarnings?: readonly string[];
  /**
   * The runtime-owned caller identity, with no PII. Adapters derive it from MCP session state or
   * the local installation, never from action args.
   */
  readonly callerIdentity?: CallerIdentity;
  readonly config?: RemitConfig;
  readonly projectConfig?: ResolvedProjectConfig;
  readonly channelEmitter?: ChannelEmitter;
  /**
   * The runtime capability resolver. A composite tool that emits cache-control hints asks it whether
   * the host understands the hint shape. The default resolver reports `anthropic_native_caching`.
   * `REMIT_DISABLE_CACHE_HINTS=1` drops that token, when the process builds its capability list.
   */
  readonly capabilityResolver?: CapabilityResolver;
  /**
   * The storage backend that startup opens once, so consumers do not import `bun:sqlite` directly.
   * When present, the same backend serves `eventStore`. It is optional because some CLI cold-start
   * paths and many tests build a context without it.
   */
  readonly storage?: StorageBackend | undefined;
  /**
   * The MCP roots-list adapter. When the client declares the `roots` capability, dispatch fetches the
   * workspace roots through it to infer `featureId`. CLI and direct-call contexts omit it and use
   * the cwd walk.
   */
  readonly rootsClient?: RootsClient;
  /** The start directory for the cwd walk in `resolveWorkspace`. The default is `process.cwd()`. */
  readonly cwd?: string;
  /**
   * The MCP `elicitation/create` adapter. When the client declares the `elicitation` capability,
   * dispatch asks the client for one missing required field instead of returning `INVALID_INPUT`.
   * It is the last resort, because it costs a transport round trip. CLI contexts omit it.
   */
  readonly elicitationClient?: ElicitationClient;
  /**
   * The observer of a claimed worktree. `settle` observes each claimed worktree with it before any gate runs.
   * The composition root sets no observer, so the constrained reader observes the tree through `observeConstrainedClaimedTree`.
   * A caller over MCP or the CLI cannot set the field.
   */
  readonly treeObserver?: TreeObserver;
  /**
   * The verification profile that the capsule of a settlement pins, with the capsule version that pins it.
   * `settle` sets it on the context of each segment, so each ladder gate of the segment gets it.
   * The composition root sets no profile, and a caller over MCP or the CLI cannot set the field.
   */
  readonly verificationProfile?: PinnedVerificationProfile;
  /** Only the bound executor supplies the winning coordinate and its stable segment identity. */
  readonly verificationInput?: {
    readonly coordinate: z.infer<typeof TaskVerificationCoordinateSchema>;
    readonly segmentOperationId: string;
  };
}

/**
 * Returns the one top-level required field that a Zod error reports as missing, or `undefined`.
 * The elicitation hand-off asks only for a single missing field.
 * Zod uses `invalid_type` for a missing field and for a wrong type. Only `issue.input === undefined`
 * tells them apart, so the `safeParse` call must pass `{ reportInput: true }`.
 * A `received` value other than absent (Zod v4) or `'undefined'` (Zod v3) also rejects the issue.
 */
export function extractSingleMissingRequiredField(
  error: import('zod').z.ZodError,
): string | undefined {
  const issues = error.issues;
  if (issues.length !== 1) return undefined;
  const only = issues[0];
  if (only === undefined) return undefined;
  if (only.code !== 'invalid_type') return undefined;
  if (only.input !== undefined) return undefined;
  if (only.path.length !== 1) return undefined;
  const key = only.path[0];
  if (typeof key !== 'string') return undefined;
  const received = (only as { received?: unknown }).received;
  if (received !== 'undefined' && received !== undefined) return undefined;
  return key;
}

function actionIsReadOnly(actionName: string, action: ToolAction | undefined): boolean {
  return action?.annotations?.readOnly === true || isReadOnlyAction(actionName);
}

function isReadOnlyReasonedAbstention(
  actionName: string,
  action: ToolAction | undefined,
): boolean {
  if (action === undefined) return false;
  if (!actionIsReadOnly(actionName, action)) return false;
  const contract = readActionContract(action);
  if (contract === undefined) return false;
  return contract.ensures.kind === 'none';
}

/**
 * The ensures that one dispatch owes. A successful no-op reply did no work, so it owes no `success`
 * ensure. The other ensures stay, and a `failure` ensure is not affected.
 */
function owedEnsures(
  ensures: DeclaredSet<ActionPostcondition>,
  handlerNoOp: boolean,
): DeclaredSet<ActionPostcondition> {
  if (!handlerNoOp || ensures.kind === 'none') return ensures;
  const [first, ...rest] = ensures.values.filter((item) => item.when !== 'success');
  if (first === undefined) {
    return { kind: 'none', because: 'a successful no-op reply did no work, so it owes no success ensure' };
  }
  return { kind: 'declared', values: [first, ...rest] };
}

/**
 * The closed set of codes of a check that did not run. The pending result is the only live producer.
 * The hosted refusal and the code of a machine with no verifier stay reserved for history, so a stored receipt reads unchanged.
 * The adapters refuse a retired action before dispatch, so its code is not in this set.
 * A failed result with one of these codes owes no ensure, because no work ran.
 *
 * The emission enforcement runs before this check. Dispatch holds the literals and imports no gate module.
 */
export const DID_NOT_RUN_CODES: readonly string[] = Object.freeze([
  'HOSTED_VERIFICATION_REFUSED',
  'HOSTED_ADEQUACY_PENDING',
  'VERIFIER_NOT_PROVISIONED',
]);

/** True for a failed result whose code is in {@link DID_NOT_RUN_CODES}. */
function didNotRun(result: ToolResult): boolean {
  return !result.success && result.error !== undefined && DID_NOT_RUN_CODES.includes(result.error.code);
}

function formatMissingEnsures(missing: readonly { readonly source: string }[]): string {
  return missing.map((item) => item.source).join(', ');
}

function ensureContractViolatedResult(
  tool: string,
  actionName: string,
  result: ToolResult,
  missing: readonly { readonly source: string }[],
): ToolResult {
  return {
    success: false,
    data: result.data,
    error: {
      code: 'ENSURE_CONTRACT_VIOLATED',
      message:
        `${tool}.${actionName} declared an ensure that was not observed after dispatch ` +
        `(${formatMissingEnsures(missing)}). A branded witness or a declaration is not ` +
        'observation — the store or the persisted-evidence reader must show the fact.',
    },
  };
}

/**
 * Verbs a read-only caller can run.
 * `doctor` is absent because it appends an event.
 */
export const READ_ONLY_ACTIONS: ReadonlySet<string> = new Set([
  'describe',
  'read_prepared_capsule',
  'inspect',
  'export',
]);

export type ReadOnlyActionsMap = typeof READ_ONLY_ACTIONS;

/**
 * The actions that stay available on a stale or mixed install, so an operator can diagnose and
 * repair it. `doctor` emits `diagnostic.executed`, so it is not in {@link READ_ONLY_ACTIONS}.
 * Without this exemption, the freshness gate blocks `doctor`.
 */
const FRESHNESS_GATE_DIAGNOSTIC_EXEMPT: ReadonlySet<string> = new Set([
  'doctor',
]);

/** True when the install-freshness gate must not block the action: it is read-only or a diagnostic exemption. */
function isFreshnessGateExempt(action: string): boolean {
  return isReadOnlyAction(action) || FRESHNESS_GATE_DIAGNOSTIC_EXEMPT.has(action);
}

/**
 * True when `action` only reads. The store-divergence check calls it directly, not through
 * {@link isFreshnessGateExempt}, so `doctor` gets no exemption from that check.
 */
function isReadOnlyAction(action: string): boolean {
  return READ_ONLY_ACTIONS.has(action);
}
/**
 * Applies the readonly capability gate. It returns `CAPABILITY_DENIED` when the caller holds
 * `remit:readonly` but not `remit`, and {@link READ_ONLY_ACTIONS} omits the action.
 * Otherwise it returns `null`.
 */
export function enforceReadonlyGate(
  action: string,
  resolver: CapabilityResolver | undefined,
): ToolResult | null {
  if (!resolver) return null;
  if (!resolver.has('remit:readonly')) return null;
  if (resolver.has('remit')) return null;
  if (READ_ONLY_ACTIONS.has(action)) return null;

  return {
    success: false,
    error: {
      code: 'CAPABILITY_DENIED',
      message: `Action "${action}" requires the remit capability. Only remit:readonly is granted.`,
      action,
    },
  };
}

/**
 * The composite handlers by tool name. `loadCompositeHandler()` reads this map first, and the lazy
 * loaders in {@link COMPOSITE_HANDLER_LOADERS} fill it on first use. A value set here takes
 * precedence over the loader. Production code must not write to this map. Tests use
 * {@link stubCompositeHandler}, which returns a restore function.
 */
export const COMPOSITE_HANDLERS: Record<string, CompositeHandler> = {};

/**
 * The tools whose composite handler is a test stub. `COMPOSITE_HANDLERS` cannot tell this, because
 * the lazy loader writes real handlers into the same map. The emission verifier and the ensures
 * check skip a stub, because those contracts belong to the registered handler.
 */
const STUBBED_COMPOSITES = new Set<string>();

/**
 * Installs a test override for a composite handler. It returns a function that restores the prior
 * value, which can be an absent key.
 */
export function stubCompositeHandler(
  tool: string,
  handler: CompositeHandler,
): () => void {
  const hadPrev = tool in COMPOSITE_HANDLERS;
  const prev = COMPOSITE_HANDLERS[tool];
  const wasStubbed = STUBBED_COMPOSITES.has(tool);
  COMPOSITE_HANDLERS[tool] = handler;
  STUBBED_COMPOSITES.add(tool);
  return () => {
    if (hadPrev) {
      COMPOSITE_HANDLERS[tool] = prev as CompositeHandler;
    } else {
      delete COMPOSITE_HANDLERS[tool];
    }
    if (wasStubbed) STUBBED_COMPOSITES.add(tool);
    else STUBBED_COMPOSITES.delete(tool);
  };
}

/**
 * The one verb router.
 * Tests can replace this loader.
 */
export const VERB_ROUTER = 'verb';

export const COMPOSITE_HANDLER_LOADERS: Record<string, () => Promise<CompositeHandler>> = {
  [VERB_ROUTER]: () => import('../../verbs/composite.js').then((m) => m.handleOrchestrate),
};

/**
 * Resolves a composite handler by tool name, or `undefined` for a tool that is not built in.
 * It caches each loaded handler in `COMPOSITE_HANDLERS`.
 */
async function loadCompositeHandler(tool: string): Promise<CompositeHandler | undefined> {
  const cached = COMPOSITE_HANDLERS[tool];
  if (cached) return cached;

  const loader = COMPOSITE_HANDLER_LOADERS[tool];
  if (!loader) return undefined;

  const handler = await loader();
  COMPOSITE_HANDLERS[tool] = handler;
  return handler;
}

/**
 * Routes a tool call to its composite handler. It strips the SDK `task` key before the
 * `.strict()` validation, and it mints the correlation context before any early event.
 * The readonly gate runs first for every tool, before inference or elicitation can append an event.
 * A built-in call then goes through inferred values, validation with a one-field elicitation, and the
 * undeclared-parameter refusal. Next come the store-divergence refusal, admission, the session-machinery interceptor and the install-freshness gate.
 *
 * The divergence refusal comes before the interceptor, because the interceptor appends an event.
 * Each handler path applies `enforceResponseEconomy`. Performance measurements stay in the capped reply. After the handler,
 * an emission violation, or an indeterminate verdict under `block`, returns a failure that keeps `data`.
 * The effects already happened, so the message tells the caller not to retry.
 * Declared ensures must then show in the store or the persisted-evidence reader.
 */
export async function dispatch(
  tool: string,
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const namedAction = typeof args.action === 'string' ? args.action : undefined;
  const probeLoader = Object.prototype.hasOwnProperty.call(COMPOSITE_HANDLER_LOADERS, tool) && tool !== VERB_ROUTER;
  const targetIsVerb = findActionInRegistry(tool) !== undefined || isInternalStep(tool);
  const actionName = targetIsVerb ? tool : namedAction;
  if (targetIsVerb && namedAction !== undefined && namedAction !== tool) {
    return {
      success: false,
      error: buildInvalidInput(`${tool}: action "${namedAction}" does not match the verb`),
    };
  }
  if (targetIsVerb && namedAction === undefined && actionName !== undefined) {
    args = { ...args, action: actionName };
  }
  const preparedDetailRead = actionName === 'read_prepared_capsule';
  if (Object.prototype.hasOwnProperty.call(args, 'task')) {
    const { task: _stripped, ...rest } = args;
    void _stripped;
    args = rest;
  }

  const stubHandler = COMPOSITE_HANDLERS[tool] ?? (actionName !== undefined ? COMPOSITE_HANDLERS[actionName] : undefined);
  let builtInHandler: CompositeHandler | undefined = stubHandler;
  if (builtInHandler === undefined) {
    try {
      const loaderKey = Object.prototype.hasOwnProperty.call(COMPOSITE_HANDLER_LOADERS, tool)
        ? tool
        : VERB_ROUTER;
      builtInHandler = await loadCompositeHandler(loaderKey);
    } catch (loadErr) {
      return {
        success: false,
        error: {
          code: 'COMPOSITE_LOAD_FAILED',
          message: `Failed to load handler for "${tool}": ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`,
        },
      };
    }
  }

  const registeredActions = getActions();
  const matchingAction = actionName === undefined
    ? undefined
    : findActionInRegistry(actionName) ?? findActionInRegistry(tool, actionName) ?? findInternalStep(actionName);

  if (!builtInHandler || actionName === undefined || (matchingAction === undefined && stubHandler === undefined && !probeLoader)) {
    return {
      success: false,
      error: {
        code: 'UNKNOWN_TOOL',
        message: `Unknown verb: ${actionName ?? tool}. Available verbs: ${registeredActions.map((action) => action.name).join(', ')}`,
      },
    };
  }

  const authorization = ctx.callerIdentity === undefined
    ? undefined
    : snapshotCallerAuthorization(ctx.callerIdentity, ctx.capabilityResolver);
  const dispatchCtx = mintDispatchContextFromRequest(args, authorization);

  const storeCameFromAmbientCascade = toPosix(path.resolve(ctx.stateDir)) === resolveStateDir();
  const storeDivergence = storeCameFromAmbientCascade
    ? detectActiveStoreDivergence()
    : undefined;

  const divergenceWarning = storeDivergence?.shouldWarn === true ? describeStoreDivergence(storeDivergence) : undefined;
  const preparedDetailWarnings = preparedDetailRead && divergenceWarning !== undefined ? [divergenceWarning] : [];

  const attachMeta = (result: ToolResult): ToolResult => {
    const existingMeta =
      typeof (result as { _meta?: unknown })._meta === 'object' &&
      (result as { _meta?: unknown })._meta !== null
        ? ((result as { _meta: Record<string, unknown> })._meta)
        : undefined;
    const correlationMeta = {
      operationId: dispatchCtx.operationId,
      correlationId: dispatchCtx.correlationId,
      ...(dispatchCtx.causationId !== undefined
        ? { causationId: dispatchCtx.causationId }
        : {}),
    };
    const mergedMeta = existingMeta
      ? { ...correlationMeta, ...existingMeta }
      : correlationMeta;
    const alreadyStated = result.error?.code === 'STORE_PATH_DIVERGENCE';
    const warnings = divergenceWarning !== undefined && !alreadyStated &&
      !(preparedDetailRead && result.warnings?.includes(divergenceWarning))
      ? [...(result.warnings ?? []), divergenceWarning]
      : result.warnings;
    return {
      ...result,
      ...(warnings !== undefined ? { warnings } : {}),
      _meta: mergedMeta,
    } as ToolResult;
  };

  return runWithDispatchContext(dispatchCtx, async () => {
  try {

  if (matchingAction === undefined) {
    return attachMeta(await builtInHandler({ ...args, action: actionName }, ctx));
  }

  const denied = enforceReadonlyGate(actionName, ctx.capabilityResolver);
  if (denied) return attachMeta(denied);

  let { action: _action, ...rest } = args;

  const inference = await applyInferredValues(rest, matchingAction, tool, actionName, ctx);
  if (inference.kind === 'refused') {
    return attachMeta({
      success: false,
      error: {
        code: inference.code,
        message: inference.message,
        ...(inference.validTargets !== undefined ? { validTargets: inference.validTargets } : {}),
      },
    });
  }
  rest = inference.args;

  const { forwarded: cleanedRest, unshaped } = selectForwardedParameters(
    rest,
    matchingAction,
    registeredActions,
  );
  let parsed = matchingAction.schema.safeParse(cleanedRest, { reportInput: true });

  if (
    !parsed.success &&
    !preparedDetailRead &&
    ctx.capabilityResolver?.isElicitationDeclared() === true &&
    ctx.elicitationClient !== undefined
  ) {
    const missingField = extractSingleMissingRequiredField(parsed.error);
    if (missingField !== undefined) {
      const actionSchema = matchingAction.schema as unknown as import('zod').z.ZodObject;
      try {
        const { performElicitation } = await import(
          '../elicitation-dispatch.js'
        );
        const elicitation = await performElicitation({
          inputSchema: actionSchema,
          missingField,
          client: ctx.elicitationClient,
          eventStore: ctx.eventStore,
          operationId: dispatchCtx.operationId,
        });
        if (elicitation.fulfilled) {
          parsed = matchingAction.schema.safeParse({
            ...cleanedRest,
            [missingField]: elicitation.value,
          });
        }
      } catch {
      }
    }
  }

  if (!parsed.success) {
    const context = `${tool}/${actionName}`;
    return attachMeta({
      success: false,
      error: formatValidationError(parsed.error, context),
    });
  }

  const ignored = findIgnoredParameters(unshaped, parsed.data);
  if (ignored.length > 0) {
    return attachMeta({
      success: false,
      error: buildIgnoredParameterError(
        tool,
        matchingAction,
        registeredActions,
        ignored,
      ),
    });
  }

  args = { action: actionName, ...parsed.data } as Record<string, unknown>;

  if (!isReadOnlyAction(actionName) && storeDivergence !== undefined) {
    const divergence = storeDivergence;
    if (divergence.active) {
      logger.child({ subsystem: 'store-divergence' }).warn(
        { tool, action: actionName, activePath: divergence.activePath, otherPath: divergence.otherPath },
        'refusing mutating action: the resolved event store diverges from the other surface',
      );
      return attachMeta({
        success: false,
        error: {
          code: 'STORE_PATH_DIVERGENCE',
          message: describeStoreDivergence(divergence),
          tool,
          action: actionName,
          expectedShape: {
            activePath: divergence.activePath,
            otherPath: divergence.otherPath,
            remedy: `WORKFLOW_STATE_DIR=${path.dirname(divergence.otherPath)}`,
            override: `${ALLOW_STORE_DIVERGENCE_ENV}=1`,
          },
        },
      });
    }
  }

  const admission = await evaluateDispatchAdmission({
    tool,
    actionName,
    action: matchingAction,
    args,
    ctx,
    authorization,
  });
  if (admission !== null) return attachMeta(admission);

  const streamId = (() => {
    const fid = (args as { featureId?: unknown }).featureId;
    return typeof fid === 'string' && fid.length > 0 ? fid : undefined;
  })();
  await runSessionMachineryConsumedInterceptor(ctx.eventStore, streamId, actionName);

  if (!isFreshnessGateExempt(actionName)) {
    const freshness = evaluateInstallFreshness({});
    if (freshness.status === 'blocked') {
      logger.child({ subsystem: 'install-freshness' }).warn(
        {
          tool,
          action: actionName,
          dimensions: freshness.mismatches.map((m) => m.dimension),
        },
        'blocking mutating action: installation is stale or mixed',
      );
      return attachMeta({
        success: false,
        error: {
          code: 'INSTALL_FRESHNESS_MISMATCH',
          message: freshness.message,
          tool,
          action: actionName,
        },
      });
    }
  }

  const coreHandler = async (a: Record<string, unknown>) => builtInHandler(a, preparedDetailRead ? { ...ctx, preparedDetailWarnings } : ctx);

  let result: ToolResult;
  const economyActionName = typeof args.action === 'string' ? args.action : undefined;
  const execute = async (): Promise<ToolResult> => {
    const startedAt = ctx.enableTelemetry && !preparedDetailRead ? performance.now() : undefined;
    const budgeted = enforceResponseEconomy(await coreHandler(args), tool, economyActionName);
    if (startedAt === undefined) return budgeted;
    let bytes = 2;
    try {
      bytes = Buffer.byteLength(JSON.stringify(budgeted), 'utf8');
    } catch {
    }
    return { ...budgeted, _perf: { ms: Math.round(performance.now() - startedAt), bytes, tokens: Math.ceil(bytes / 4) } };
  };
  result = await execute();

  const dispatchedActionName = typeof args.action === 'string' ? args.action : '';
  const dispatchedAction =
    dispatchedActionName === '' ? undefined : findActionInRegistry(tool, dispatchedActionName);
  const dispatchedContract = dispatchedAction === undefined ? undefined : readActionContract(dispatchedAction);
  const observedStreamId = observationStreamId(args, dispatchedContract);
  const readOnlyAbstention = isReadOnlyReasonedAbstention(dispatchedActionName, dispatchedAction);

  const emissionVerdict = await runEmissionVerifierInterceptor(ctx.eventStore, {
    tool,
    action: dispatchedActionName,
    operationId: dispatchCtx.operationId,
    streamId: observedStreamId,
    declared: verifierDeclaredEmissions(dispatchedContract),
    handlerStubbed: STUBBED_COMPOSITES.has(tool) || STUBBED_COMPOSITES.has(dispatchedActionName),
    handlerSucceeded: result.success,
    readOnlyAbstention,
    reply: result.data,
    ...(ctx.projectConfig !== undefined ? { projectConfig: ctx.projectConfig } : {}),
  });

  if (emissionViolationBlocks(emissionVerdict, ctx.projectConfig)) {
    const undelivered = [
      ...emissionVerdict.missingEvents,
      ...emissionVerdict.lifecycleViolations.map((v) => v.event),
    ];
    return attachMeta({
      success: false,
      data: result.data,
      error: {
        code: 'EMISSION_CONTRACT_VIOLATED',
        message:
          `${tool}.${dispatchedActionName} declares an ` +
          `unconditional emission that did not land: ${undelivered.join(', ')}. ` +
          'THE OPERATION COMPLETED AND ITS EFFECTS ARE PERFORMED — do NOT retry this ' +
          'call; retrying repeats a mutation that already succeeded. Its result is ' +
          'preserved on `data`. What failed is the bookkeeping: the declaration and ' +
          'the handler have drifted, which is a Remit defect rather than a ' +
          "malformed call. Reconcile the action's `autoEmits` with what its handler " +
          'appends; to surface the finding without failing the run, set ' +
          '`events.emission-enforcement: advisory` in `.remit.yml`.',
      },
    });
  }

  if (emissionVerdict.status === 'violated') {
    return attachMeta(result);
  }

  if (emissionVerdict.status === 'indeterminate') {
    if (emissionIndeterminacyBlocks(emissionVerdict, ctx.projectConfig)) {
      return attachMeta({
        success: false,
        data: result.data,
        error: {
          code: EMISSION_INDETERMINATE_ERROR_CODE,
          message:
            `${tool}.${dispatchedActionName} declares unconditional emissions ` +
            `(${emissionVerdict.required.join(', ')}) that could not be verified: ` +
            `${describeEmissionIndeterminacy(emissionVerdict)}. THE OPERATION COMPLETED ` +
            'AND ITS EFFECTS ARE PERFORMED — do NOT retry this call; retrying repeats a ' +
            'mutation that already succeeded. Its result is preserved on `data`. What ' +
            'failed is the verification, not the work: no evidence was read either way, ' +
            'so the run refuses to assert the contract held. Restore the event store and ' +
            'inspect the operation; to surface this without failing the run, set ' +
            '`events.emission-enforcement: advisory` in `.remit.yml`.',
        },
      });
    }
    result = {
      ...result,
      warnings: [
        ...(result.warnings ?? []),
        emissionIndeterminacyWarning(tool, dispatchedActionName, emissionVerdict),
      ],
    };
  }

  if (
    dispatchedContract !== undefined &&
    dispatchedContract.ensures.kind === 'declared' &&
    !STUBBED_COMPOSITES.has(tool) &&
    !STUBBED_COMPOSITES.has(dispatchedActionName) &&
    !readOnlyAbstention &&
    !didNotRun(result)
  ) {
    const ensures = owedEnsures(
      dispatchedContract.ensures,
      result.success && isHandlerNoOpReply(result.data),
    );
    const applicable = applicableEnsures(
      ensures,
      result.success ? 'success' : 'failure',
    );
    if (applicable.length === 0) {
      return attachMeta(result);
    }
    if (observedStreamId === undefined || observedStreamId.length === 0) {
      return attachMeta(
        ensureContractViolatedResult(
          tool,
          dispatchedActionName,
          result,
          applicable,
        ),
      );
    }
    let observation: ActionPostconditionObservation;
    try {
      observation = await observeActionPostconditions({
        ensures,
        store: ctx.eventStore,
        evidence: ctx.eventStore,
        streamId: observedStreamId,
        operationId: dispatchCtx.operationId,
        outcome: result.success ? 'success' : 'failure',
        artifactResolver: evidenceArtifactResolver(ctx.stateDir),
        reply: result.data,
      });
    } catch {
      observation = { status: 'violated' as const, missing: applicable };
    }
    if (observation.status === 'violated') {
      return attachMeta(
        ensureContractViolatedResult(tool, dispatchedActionName, result, observation.missing),
      );
    }
  }

  return attachMeta(result);
  } catch (error) {
    return attachMeta({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Unhandled dispatch error',
      },
    });
  }
  });
}
