/**
 * The Exarchos tool registry: the one place that declares each action. The MCP adapter, dispatch,
 * `describe`, the CLI verb tree, and the contract meta-model are projections of these declarations.
 * The running server uses the runtime projections, not a `compile()` descriptor. Thus a new
 * action needs only a declaration here.
 *
 * `contract/compiler/runtime-authority.ts` compares the meta-model with the runtime projections.
 * It catches a wrong projection but not a wrong declaration here, because each projection reads
 * the same declaration.
 *
 * The capped-shape constructors and the compile-time proof aliases are re-exported here. Thus the
 * old import path still works, and `tsc` checks the aliases from this module.
 */

export { coercedRecord, coercedPositiveInt, coercedNonnegativeInt, coercedStringArray, coercedIntArray } from '../coerce.js';

export { CappedDataSchema, withCappedShape } from '../output-schema-declaration.js';

export type {
  CliActionHints,
  CliToolHints,
  DispatchHints,
  EconomyHints,
} from './hints.js';
export {
  DEFAULT_ECONOMY_BUDGET_TOKENS,
  DESCRIBE_ECONOMY_BUDGET_TOKENS,
  EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS,
  RUNBOOK_ECONOMY_BUDGET_TOKENS,
  resolveEconomyBudget,
} from './hints.js';

export type {
  GateMetadata,
  AutoEmission,
  ReservedEventAppendRegistration,
} from './gate-metadata.js';
export {
  RESERVED_EVENT_APPEND_REGISTRY,
  getReservedEventAppendRegistration,
} from './gate-metadata.js';

export type { ActionAnnotations } from './annotations.js';
export { ActionAnnotationsSchema, validateAnnotations, validateAction } from './annotations.js';

export type {
  ActionContract,
  ActionContractErrorCode,
  ActionEmission,
  ActionPostcondition,
  ActionRequirement,
  ActionResource,
  DeclaredSet,
  ExecutionAuthority,
  HostObligation,
  ReplayPolicy,
} from './action-contract.js';
export {
  ACTION_RESOURCE_KINDS,
  ActionContractError,
  AGENT_SPAWN_CAPABILITY,
  HOST_OBLIGATIONS,
  actionContractCanonicalBytes,
  contractEmissionsOf,
  contractEnsuredEventsOf,
  declared,
  none,
  normalizeActionContract,
  withActionContract,
} from './action-contract.js';

export type {
  ToolAction,
  ContractedToolAction,
  CompositeTool,
  BuiltinToolAction,
  BuiltinActionDraft,
  BuiltinCompositeTool,
  ExtensionToolAction,
  ExtensionActionDraft,
  ExtensionCompositeTool,
} from './types.js';

export { buildCompositeSchema, buildRegistrationSchema, buildToolDescription } from './schema-builders.js';

export { ALL_PHASES } from './phases.js';

export {
  MetaDeprecationSchema,
  WorkflowSetOutputSchema,
  WorkflowTransitionOutputSchema,
  WorkflowUpdateOutputSchema,
  TelemetryViewOutputSchema,
} from './output-schemas.js';

import { TOOL_REGISTRY } from './tools.js';
import type { CompositeTool, ToolAction } from './types.js';

export { TOOL_REGISTRY };

export type { RetiredAction, RetiredActionSuccessor } from './retired-actions.js';
export { ACTION_RETIRED, RETIRED_ACTIONS, retiredActionOf, retiredActionResult } from './retired-actions.js';

export {
  INTERNAL_STEPS,
  INTERNAL_STEP_TOOL,
  findInternalStep,
  findStepOrAction,
  isInternalStep,
  withInternalSteps,
} from './internal-steps.js';

/** The closed tool registry. No tool registers at run time, so this is the built-in `TOOL_REGISTRY`. */
export function getFullRegistry(): readonly CompositeTool[] {
  return TOOL_REGISTRY;
}

/** The registered action `actionName` of the tool `toolName`, or undefined when the registry does not hold it. */
export function findActionInRegistry(toolName: string, actionName: string): ToolAction | undefined {
  const tool = TOOL_REGISTRY.find((t) => t.name === toolName);
  return tool?.actions.find((a) => a.name === actionName);
}

export type {
  _OutputSchemaNewActionDeclaringVacuousFailsCompile,
  _OutputSchemaNewActionDeclaringVacuousIsNotRegistered,
  _OutputSchemaNewActionCannotBeWaived,
  _OutputSchemaRegistryActionUsingExtensionEscapeFailsCompile,
  _OutputSchemaExtensionActionIsNotABuiltinDeclaration,
  _OutputSchemaRegistryDoorRejectsUnnarrowedTools,
  _OutputSchemaCappedShapeSatisfiesTheField,
  _OutputSchemaWaiverSatisfiesTheField,
  _OutputSchemaExtensionEscapeSatisfiesTheExtensionField,
  _OutputSchemaBuiltinActionIsAToolAction,
  _OutputSchemaExtensionActionIsAToolAction,
  _OutputSchemaExtensionToolIsACompositeTool,
  _ActionContractOmittedFromToolActionFailsCompile,
  _ActionContractOmittedFromBuiltinActionFailsCompile,
  _ActionContractOmittedFromExtensionActionFailsCompile,
  _ActionContractSatisfiesContractedToolAction,
} from './type-assertions.js';
