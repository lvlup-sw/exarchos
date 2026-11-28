/**
 * The output schemas of the workflow feedback, sync and telemetry actions, and the deprecated
 * workflow write wrappers. Each action schema wraps `EnvelopeSchema`. The module also re-exports `CappedDataSchema` and `withCappedShape` from
 * `output-schema-declaration.ts`, which keeps the brand mint private. Thus `withCappedShape` is the
 * only constructor of a substantive `outputSchema`.
 */

import { EnvelopeSchema } from '../contract/schemas/envelope.js';
import { z } from 'zod';

/**
 * The typed `_meta.deprecation` sub-shape. `since` and `removeIn` are non-empty semver strings.
 * `replacement` names the canonical action that replaces the deprecated one.
 */
export const MetaDeprecationSchema = z.object({
  since: z.string().min(1).describe('Version when this action was deprecated (semver)'),
  removeIn: z.string().min(1).describe('Version when this action is removed (semver)'),
  replacement: z.string().min(1).describe('Canonical action name that supersedes this one'),
});

/**
 * When `_meta` carries a `deprecation` slot, the slot must match {@link MetaDeprecationSchema}. The
 * slot is optional. `_meta` uses `passthrough()`, so the other `_meta` keys of the envelope survive
 * the intersection.
 */
const MetaDeprecationConstraint = z.object({
  _meta: z.object({
    deprecation: MetaDeprecationSchema.optional(),
  }).passthrough().optional(),
}).passthrough();

/**
 * The `outputSchema` of the `exarchos_workflow.set` action, which the registry does not declare.
 * No registry action uses this constant.
 *
 * @deprecated Use `EnvelopeSchema(dataSchema)` from `contract/schemas/envelope.ts`. The removal
 * target is v2.12.
 */
export const WorkflowSetOutputSchema = EnvelopeSchema(z.unknown()).and(
  MetaDeprecationConstraint,
);

/**
 * The old `outputSchema` of `exarchos_workflow.transition`: the envelope plus the typed
 * `_meta.deprecation` constraint. No registry action uses this constant. The action now declares
 * {@link WorkflowStateWriteOutputSchema}.
 *
 * @deprecated Use `EnvelopeSchema(dataSchema)` from `contract/schemas/envelope.ts`, with the
 * success-data shape of the action. The removal target is v2.12.
 */
export const WorkflowTransitionOutputSchema = EnvelopeSchema(z.unknown()).and(
  MetaDeprecationConstraint,
);

/**
 * The old `outputSchema` of `exarchos_workflow.update`: the envelope without the
 * `_meta.deprecation` constraint. No registry action uses this constant. The action now declares
 * {@link WorkflowStateWriteOutputSchema}.
 *
 * @deprecated Use `EnvelopeSchema(dataSchema)` from `contract/schemas/envelope.ts`. The removal
 * target is v2.12.
 */
export const WorkflowUpdateOutputSchema = EnvelopeSchema(z.unknown());

/**
 * The success data of `exarchos_workflow.feedback`: the recorded event. The upstream fields of older
 * releases stay with their no-endpoint values: `upstreamConfigured` false, `configuredEndpoint` null and `upstreamDelivered` false.
 */
const WorkflowFeedbackDataSchema = z
  .object({
    recorded: z.literal(true),
    stream: z.string(),
    sequence: z.number().int().nonnegative(),
    message: z.string(),
    upstreamConfigured: z.boolean(),
    configuredEndpoint: z.string().nullable(),
    upstreamDelivered: z.boolean(),
  })
  .passthrough();

/** The `outputSchema` of `exarchos_workflow.feedback`. */
export const WorkflowFeedbackOutputSchema = EnvelopeSchema(WorkflowFeedbackDataSchema);

export { CappedDataSchema, withCappedShape } from '../output-schema-declaration.js';
export { PreparedDetailOutputSchema } from '../verbs/prepare/schemas.js';
