/**
 * The success `data` schema of the `onboard` verb. The registry declares it as the output schema,
 * and the handler builds its payload from the inferred types.
 */
import { z } from 'zod';
import { ReconcilePlanSchema, ReconcileResultSchema } from '../../dispatch/core/onboarding/types.js';

/** The VERIFY stage summary: the post-apply doctor re-diff residual. */
export const OnboardVerifySchema = z.object({
  /** Plan steps still outstanding after apply (the re-diff). */
  residual: ReconcilePlanSchema,
  /** Count of residual checks whose status is a blocking `Fail`. */
  residualBlocking: z.number().int().nonnegative(),
  /** The names of the blocking checks that still fail. */
  blockingChecks: z.array(z.string()),
});
export type OnboardVerify = z.infer<typeof OnboardVerifySchema>;

/** The `onboard` result payload. Its shape is the same for both `--format` values. */
export const OnboardOutputSchema = z.object({
  /** True when this run scaffolded a greenfield repo. */
  greenfield: z.boolean(),
  /** True for a dry run: a plan only, with no writes and no events. */
  dryRun: z.boolean(),
  /** The reconcile plan, which is the structured doctor diff. */
  plan: ReconcilePlanSchema,
  /** The apply result. It is absent on a dry run. */
  result: ReconcileResultSchema.optional(),
  /** The VERIFY summary. It is absent on a dry run, because nothing changed. */
  verify: OnboardVerifySchema.optional(),
  /** Wall-clock duration of the whole pipeline, in milliseconds. */
  durationMs: z.number().int().nonnegative(),
});
export type OnboardOutput = z.infer<typeof OnboardOutputSchema>;
