import { withCappedShape } from '../../../output-schema-declaration.js';
import { ExportOutputSchema } from '../../../projections/views/lifecycle/export.js';
import { ReceiptOutputSchema } from '../../../verbs/receipt/handler.js';
import { FindArgumentsSchema, FindOutputSchema } from '../../../projections/views/lifecycle/find.js';
import {
  DESIGN_ECONOMY_BUDGET_TOKENS,
  DesignArgumentsSchema,
  DesignOutputSchema,
} from '../../../projections/views/design-units/read-schema.js';
import { InspectOutputSchema, InspectQuerySchema } from '../../../projections/views/lifecycle/inspect.js';
import { limitField as lifecycleLimitField, outputField as lifecycleOutputField } from '../../../projections/views/lifecycle/schema-fields.js';
import { z } from 'zod';
import { declared, none, withActionContract, type ActionContract } from '../../action-contract.js';
import { LOCAL_MUTATION_OPEN_WORLD, READ_ONLY_LOCAL } from '../../annotations.js';
import { ALL_PHASES, ROLE_ANY, featureIdSchema } from '../../phases.js';
import type { BuiltinActionDraft, BuiltinToolAction } from '../../types.js';

const READ_ONLY_VIEW_CONTRACT = {
  requires: none('read-only view has no admission obligations'),
  ensures: none('read-only view returns an ephemeral projection with no durable postcondition'),
  needs: none('read-only view folds in-process projections'),
  touches: {
    frame: 'single-machine',
    resources: none('read-only view does not claim exclusive stream, path, worktree, or git-ref ownership'),
  },
  executionAuthority: { kind: 'local' },
  replay: { kind: 'safe-repeat' },
  emissions: none('read-only view emits no catalog events'),
} satisfies ActionContract;

const EXPORT_VIEW_CONTRACT = {
  requires: none('export does not require admission gates or corroboration'),
  ensures: declared(
    { source: 'event-append', when: 'success', event: 'export.requested' },
    { source: 'event-append', when: 'success', event: 'export.executed' },
  ),
  needs: declared('fs:read', 'fs:write'),
  touches: {
    frame: 'single-machine',
    resources: declared(
      { kind: 'stream', selector: 'workflow' },
      { kind: 'path', selector: 'export-bundle' },
    ),
  },
  executionAuthority: { kind: 'local' },
  replay: { kind: 'claim-required', scope: 'stream-subject-request' },
  emissions: declared(
    {
      event: 'export.requested',
      condition: 'conditional',
      owner: 'view',
      role: 'primary',
    },
    {
      event: 'export.executed',
      condition: 'conditional',
      owner: 'view',
      role: 'primary',
    },
  ),
} satisfies ActionContract;

const RECEIPT_CONTRACT = {
  requires: none('receipt does not require admission gates or corroboration'),
  ensures: none('receipt writes a file outside the event store and appends no event'),
  needs: declared('fs:read', 'fs:write'),
  touches: {
    frame: 'single-machine',
    resources: declared(
      { kind: 'stream', selector: 'workflow' },
      { kind: 'path', selector: 'receipt-file' },
    ),
  },
  executionAuthority: { kind: 'local' },
  replay: { kind: 'safe-repeat' },
  emissions: none('receipt appends no event, so its head is the stream head that it read'),
} satisfies ActionContract;

const LIFECYCLE_VIEW_DECLARATIONS: readonly BuiltinActionDraft[] = [
  {
    name: 'inspect',
    description:
      'Read one workflow from its event stream. The result shows its phase, artifacts, task progress, and recent events. ' +
      'An unknown featureId returns workflowExists:false. Limit bounds the event list. Use at for a historical state, ' +
      'diff for changes between two bounds, firstWhen for the earliest recorded state where a path matches a value, ' +
      'or capsuleDiff n..m for the checked delta between two pinned capsules, read from custody.',
    schema: InspectQuerySchema.safeExtend({
      featureId: featureIdSchema,
      limit: lifecycleLimitField.optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    cli: {
      topLevel: 'inspect',
      flags: { featureId: { alias: 'f' } },
      examples: [
        'remit inspect -f my-feature',
        'remit inspect -f my-feature --at 12',
        'remit inspect -f my-feature --diff 8..12',
        'remit inspect -f my-feature --first-when phase=delegate',
        'remit inspect -f my-feature --capsule-diff 1..2',
      ],
    },
    /** Admits the projection and the capped `{summary,counts,firstPage}` envelope of dispatch. */
    outputSchema: withCappedShape(InspectOutputSchema),
    annotations: READ_ONLY_LOCAL,
  },
  /**
   * The diagnostic bundle. `export` writes a zip of one workflow to a path outside `.remit/`,
   * so it is the write leg of these verbs. The `export.requested` and `export.executed` pair
   * journals the write. A cold probe of an unknown `featureId` writes nothing and emits no event.
   */
  {
    name: 'export',
    description:
      'Write a replayable diagnostic zip for one workflow. It contains events.jsonl, the folded ' +
      'state.json, metadata.json, available artifacts, and digest-verified settlement bundles. ' +
      'The manifest lists missing references. The default path is ./<featureId>-export.zip. ' +
      'Use output to choose another path outside .remit/. The export journal resumes an interrupted ' +
      'write without duplicating its intent. An unknown featureId returns workflowExists:false ' +
      'without files or events. Use inspect for live status or prepare and settle to advance a workflow.',
    schema: z.object({
      featureId: featureIdSchema,
      /** The destination file path, not a format enum. The shared field module supplies the base type. */
      output: lifecycleOutputField.optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    /** The resolver mints `fs:write` for the bundle write, kept to the worktree of the caller. */
    posture: 'task-isolated',
    cli: {
      /** Also a top-level CLI verb, `remit export`. */
      topLevel: 'export',
      flags: { featureId: { alias: 'f' }, output: { alias: 'o' } },
      examples: [
        'remit vw export -f my-feature -o ./my-feature-export.zip',
        'remit export -f my-feature -o ./my-feature-export.zip',
      ],
    },
    /** Admits the bundle-write result and the capped envelope of dispatch. */
    outputSchema: withCappedShape(ExportOutputSchema),
    /** Open world, because it writes a file outside the managed store. */
    annotations: LOCAL_MUTATION_OPEN_WORLD,
  },
  /**
   * The signed receipt of the latest settlement. It holds the hash chain of the stream, so
   * `remit verify-receipt` checks it with no store access.
   */
  {
    name: 'receipt',
    description:
      'Write the signed receipt of the latest settlement of one workflow. It holds the design, capsule and ' +
      'settlement bundle digests, the Git revision, the settled row and every row of the stream with its ' +
      'hash. An Ed25519 key in the state directory signs it. The default path is ./<featureId>-receipt.json. ' +
      'Check it anywhere with remit verify-receipt <file>. A workflow with no settlement refuses with NOT_SETTLED. ' +
      'The file holds authored design text, so keep it private unless you reviewed it.',
    schema: z.object({
      featureId: featureIdSchema,
      /** The destination file path. */
      file: z.string().min(1).describe('The receipt file to write. The default is ./<featureId>-receipt.json.').optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    posture: 'task-isolated',
    cli: {
      topLevel: 'receipt',
      flags: { featureId: { alias: 'f' } },
      examples: [
        'remit receipt -f my-feature',
        'remit receipt -f my-feature --file ./my-feature-receipt.json',
      ],
    },
    outputSchema: withCappedShape(ReceiptOutputSchema),
    /** Ed25519 signatures are deterministic, so a repeat over the same head writes the same bytes. */
    annotations: { ...LOCAL_MUTATION_OPEN_WORLD, idempotent: true },
  },
  /** Discovery over envelope fields. A hit is a pin that the other reads open. */
  {
    name: 'find',
    description:
      'List the prepared capsules whose envelope fields match a query: workflow id and type, capsule digest, ' +
      'definition and design versions, track, goals, task ids and titles, files, invariant ids and settle outcome. ' +
      'Name one workflow with featureId, or pass all for every local workflow. Exact matches rank first. ' +
      'A hit is a pin (streamId, capsuleVersion, capsuleDigest). Open it with capsule, inspect or verify-receipt. ' +
      'Task instructions, bound knowledge and design text are not searched. It appends no event.',
    schema: FindArgumentsSchema,
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    cli: {
      topLevel: 'find',
      flags: { featureId: { alias: 'f' }, query: { alias: 'q' } },
      examples: ['remit find -q I-12 --all', 'remit find -f my-feature -q retry'],
    },
    outputSchema: withCappedShape(FindOutputSchema),
    annotations: READ_ONLY_LOCAL,
  },
  /** The read of the design units that prepare wrote. A unit is a requirement, a task, a decision or a section of the design. */
  {
    name: 'design',
    description:
      'Read the design units that prepare wrote: requirements, tasks, decisions and sections of the approved design. ' +
      'Pass id for units by reference <feature>#<id>[@<version>]. Pass featureId with taskId, or files, for the context of a task: ' +
      'the task, the text of each requirement that it implements and its decisions, and no other task. Pass query to find units ' +
      'by text, as heads: reference, kind, title, state and size. Pass featureId alone for the outline of the workflow. ' +
      'Pass current with path for the live units of each local workflow whose tasks touch a file under the path, newest first. ' +
      'Pass history with a reference for each version of the unit and each ledger row that changed its state, with the actor of a ' +
      'decision. Pass featureId with export decisions or record for markdown from the units. ' +
      'budget bounds the tokens of the units, most relevant first, and the answer names each unit that it left out. parts selects ' +
      'intent, decisions, state and result. ifDigest returns unchanged:true when the answer has that digest. The text comes from ' +
      'the local store, so no docs mount is needed. For a record under 4 KB, or an answer of more than half of the record, a read of ' +
      'unit text returns fileRead with the path and the digest of the record in place of the unit text, when that file is under the ' +
      'working directory with the same bytes. The units then keep their other parts. It appends no event.',
    schema: DesignArgumentsSchema,
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    cli: {
      topLevel: 'design',
      flags: { featureId: { alias: 'f' }, query: { alias: 'q' }, taskId: { alias: 't' } },
      examples: [
        'remit design --id my-feature#DR-3',
        'remit design -f my-feature -t T-04',
        'remit design --files src/a.ts,src/b.ts',
        'remit design -q "operator grant"',
        'remit design -f my-feature --budget 2000 --parts intent,state',
        'remit design --current --path src/verbs/prepare/',
        'remit design --history my-feature#DR-3',
        'remit design -f my-feature --export decisions',
      ],
    },
    economy: { budgetTokens: DESIGN_ECONOMY_BUDGET_TOKENS },
    outputSchema: withCappedShape(DesignOutputSchema),
    annotations: READ_ONLY_LOCAL,
  },
];

export const lifecycleViewActions: readonly BuiltinToolAction[] = LIFECYCLE_VIEW_DECLARATIONS.map((action) =>
  withActionContract(
    action,
    action.name === 'export' ? EXPORT_VIEW_CONTRACT : action.name === 'receipt' ? RECEIPT_CONTRACT : READ_ONLY_VIEW_CONTRACT,
    { annotations: action.annotations },
  ),
);
