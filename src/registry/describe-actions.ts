import { EnvelopeSchema } from '../contract/schemas/envelope.js';
import { EventDescribeOutputSchema, WorkflowDescribeOutputSchema } from '../contract/schemas/describe.js';
import { vacuityWaiver, withCappedShape } from '../output-schema-declaration.js';
import type { VacuityWaiverId } from '../output-schema-vacuity-allowlist.js';
import { z } from 'zod';
import { none, withActionContract, type ActionContract } from './action-contract.js';
import { READ_ONLY_LOCAL } from './annotations.js';
import { DESCRIBE_ECONOMY_BUDGET_TOKENS, EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS } from './hints.js';
import { ALL_PHASES, ROLE_ANY } from './phases.js';
import type { BuiltinToolAction } from './types.js';

const DESCRIBE_CONTRACT = {
  requires: none('describe is a read-only schema query with no admission obligations'),
  ensures: none('describe returns ephemeral schema text with no durable postcondition'),
  needs: none('describe inspects in-process registry state'),
  touches: {
    frame: 'single-machine',
    resources: none('describe does not touch streams, paths, worktrees, or git refs'),
  },
  executionAuthority: { kind: 'local'},
  replay: { kind: 'safe-repeat'},
  emissions: none('describe emits no catalog events'),
} satisfies ActionContract;

const describeSchema = z.object({
  actions: z.array(z.string()).min(1).max(10)
    .describe('Action names to describe. Returns full schema + description for each.')
    .optional(),
  config: z.boolean()
    .describe('When true, returns annotated project config showing values and sources.')
    .optional(),
  eventTypes: z.array(z.string()).min(1).max(20)
    .describe('Event type names to describe. Returns data schema, emission source, and built-in status for each.')
    .optional(),
  emissionGuide: z.boolean().optional()
    .describe('When true, returns the full event emission catalog grouped by source.'),
});

/**
 * Create the shared describe action for composite tools.
 * Its output is verbose by design, so it gets the describe token budget.
 */
export function makeDescribeAction(waiverId: VacuityWaiverId): BuiltinToolAction {
  return withActionContract(
    {
      name: 'describe',
      description: 'Return full schemas, descriptions, gate metadata, and phase/role info for specific actions',
      schema: describeSchema,
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      economy: { budgetTokens: DESCRIBE_ECONOMY_BUDGET_TOKENS },
      outputSchema: vacuityWaiver(waiverId),
      annotations: READ_ONLY_LOCAL,
    },
    DESCRIBE_CONTRACT,
    { annotations: READ_ONLY_LOCAL },
  );
}

/** The workflow describe schema accepts action names and a config request. */
const workflowDescribeSchema = z.object({
  actions: z.array(z.string()).min(1).max(10)
    .describe('Action names to describe. Returns full schema + description for each.')
    .optional(),
  config: z.boolean()
    .describe('When true, returns annotated project config showing values and sources (default vs .remit.yml).')
    .optional(),
});

/**
 * Creates the workflow describe action. It returns annotated project config on request.
 * Its output is verbose by design, so it gets the describe token budget.
 * It declares {@link WorkflowDescribeOutputSchema}, so it takes no waiver id.
 */
export function makeWorkflowDescribeAction(): BuiltinToolAction {
  return withActionContract(
    {
      name: 'describe',
      description: 'Return full schemas, descriptions, gate metadata, and phase/role info for specific actions. Optionally return annotated project config.',
      schema: workflowDescribeSchema,
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      economy: { budgetTokens: DESCRIBE_ECONOMY_BUDGET_TOKENS },
      outputSchema: withCappedShape(WorkflowDescribeOutputSchema),
      annotations: READ_ONLY_LOCAL,
    },
    DESCRIBE_CONTRACT,
    { annotations: READ_ONLY_LOCAL },
  );
}

const eventDescribeSchema = z.object({
  actions: z.array(z.string()).min(1).max(10)
    .describe('Action names to describe. Returns full schema + description for each.')
    .optional(),
  eventTypes: z.array(z.string()).min(1).max(20)
    .describe('Event type names to describe. Returns data schema, emission source, and built-in status for each.')
    .optional(),
  emissionGuide: z.boolean().optional()
    .describe('When true, returns the full event emission catalog grouped by source'),
});

/**
 * The one describe verb. It returns action schemas, project config, event schemas, or the emission guide.
 * The output object is open because each request asks for a different subset of those blocks.
 */
export function makeUnifiedDescribeAction(): BuiltinToolAction {
  return withActionContract(
    {
      name: 'describe',
      description: 'Return action schemas, project config, event schemas, or the emission guide. At least one of actions, config, eventTypes, or emissionGuide is required.',
      schema: describeSchema,
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      economy: { budgetTokens: EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS },
      outputSchema: withCappedShape(EnvelopeSchema(z.object({}).passthrough())),
      annotations: READ_ONLY_LOCAL,
      cli: { flags: { config: { alias: 'c' } } },
    },
    DESCRIBE_CONTRACT,
    { annotations: READ_ONLY_LOCAL },
  );
}

export function makeEventDescribeAction(): BuiltinToolAction {
  return withActionContract(
    {
      name: 'describe',
      description: 'Return schemas for actions and/or event types, or the emission guide. At least one of actions, eventTypes, or emissionGuide must be provided.',
      schema: eventDescribeSchema,
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      economy: { budgetTokens: EVENT_DESCRIBE_ECONOMY_BUDGET_TOKENS },
      outputSchema: withCappedShape(EventDescribeOutputSchema),
      annotations: READ_ONLY_LOCAL,
    },
    DESCRIBE_CONTRACT,
    { annotations: READ_ONLY_LOCAL },
  );
}
