import { withCappedShape } from '../../../output-schema-declaration.js';
import { ExportOutputSchema } from '../../../projections/views/lifecycle/export.js';
import { InspectOutputSchema } from '../../../projections/views/lifecycle/inspect.js';
import { followField, limitField as lifecycleLimitField, outputField as lifecycleOutputField } from '../../../projections/views/lifecycle/schema-fields.js';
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

const LIFECYCLE_VIEW_DECLARATIONS: readonly BuiltinActionDraft[] = [
  /**
   * The single-workflow projection. It folds one feature stream through `resolveWorkflowState`
   * and appends nothing. A cold probe of an unknown `featureId` returns `workflowExists: false`
   * and emits no event.
   */
  {
    name: 'inspect',
    description:
      'Project a single workflow in one read: state (phase / workflowType / timestamps via the canonical event-store-first resolveWorkflowState — SQLite is the only source of truth, NEVER .state.json presence), the recent event tail + the latest dispatch correlation tuple, the artifact map, and task progress (roster + counts-by-status). Read-only; emits no events. Cold-probe safe: an unknown/never-init\'d featureId returns workflowExists:false and appends nothing (no phantom stream). Bound the event tail with limit (the full state/artifacts/tasks are always complete). Use for: a one-call status snapshot of a specific workflow. Do NOT use for: advancing a workflow (a settlement or a prepare advances it: use exarchos settle or exarchos prepare).',
    schema: z.object({
      featureId: featureIdSchema,
      /**
       * Shared field shapes. `limit` bounds the recent-event tail. `follow` gives the CLI its
       * `--follow` flag.
       */
      limit: lifecycleLimitField.optional(),
      follow: followField.optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    cli: {
      /**
       * The top-level `exarchos describe` verb maps to `inspect`. The schema `describe` is only a
       * per-tool subcommand, so the two names do not collide. A build-time guard checks the
       * top-level namespace.
       */
      topLevel: 'describe',
      flags: { featureId: { alias: 'f' } },
      examples: [
        'exarchos vw inspect -f my-feature',
        'exarchos describe -f my-feature',
      ],
    },
    /** Admits the projection and the capped `{summary,counts,firstPage}` envelope of dispatch. */
    outputSchema: withCappedShape(InspectOutputSchema),
    annotations: READ_ONLY_LOCAL,
  },
  /**
   * The diagnostic bundle. `export` writes a zip of one workflow to a path outside `.exarchos/`,
   * so it is the write leg of these verbs. The `export.requested` and `export.executed` pair
   * journals the write. A cold probe of an unknown `featureId` writes nothing and emits no event.
   */
  {
    name: 'export',
    description:
      "Write a portable diagnostic zip bundle of ONE workflow to disk: events.jsonl (the domain event stream, one JSON event/line), state.json (fold(events.jsonl) via the canonical projection — replaying events.jsonl reconstructs it), metadata.json (featureId / eventCount / phase / workflowType / artifacts + missingArtifacts), artifacts/ (the available artifact files), and bundles/ (the original bytes of digest-verified settlement bundles). The manifest lists missing references. Default destination ./<featureId>-export.zip; override with output. Writes to a path OUTSIDE .exarchos/ (openWorld) and journals the INV-13 export.requested → export.executed pair around the write, so a crash between the two is completed WITHOUT duplicating the intent and a fresh invocation mints a new pair (INV-8). Cold-probe safe: an unknown featureId returns workflowExists:false, writes no zip and emits no events. Use for: capturing a self-contained, replayable snapshot of a workflow for diagnosis or handoff. Do NOT use for: a live status snapshot (use inspect); advancing the workflow (a settlement or a prepare advances it: use exarchos settle or exarchos prepare).",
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
      /** Also a top-level CLI verb, `exarchos export`. */
      topLevel: 'export',
      flags: { featureId: { alias: 'f' }, output: { alias: 'o' } },
      examples: [
        'exarchos vw export -f my-feature -o ./my-feature-export.zip',
        'exarchos export -f my-feature -o ./my-feature-export.zip',
      ],
    },
    /** Admits the bundle-write result and the capped envelope of dispatch. */
    outputSchema: withCappedShape(ExportOutputSchema),
    /** Open world, because it writes a file outside the managed store. */
    annotations: LOCAL_MUTATION_OPEN_WORLD,
  },
];

export const lifecycleViewActions: readonly BuiltinToolAction[] = LIFECYCLE_VIEW_DECLARATIONS.map((action) =>
  withActionContract(
    action,
    action.name === 'export' ? EXPORT_VIEW_CONTRACT : READ_ONLY_VIEW_CONTRACT,
    { annotations: action.annotations },
  ),
);
