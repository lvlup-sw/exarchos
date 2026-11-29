/**
 * Helpers that read the success `data` schema of an {@link EnvelopeSchema} union. The output-schema
 * declaration and the delivery-closure audit read them. The worktree read actions that this module
 * once typed are retired, and the helpers stay at this path for their importers.
 */

import { z } from 'zod';
import type { EnvelopeSchema } from '../../contract/schemas/envelope.js';

/**
 * True when an `outputSchema` types its success `data`, that is, when `data` is neither
 * `z.unknown()` nor `z.any()`. Both accept any payload and defeat the typed-output conformance
 * guard.
 */
export function envelopeDataSchemaIsTyped(outputSchema: z.ZodType): boolean {
  const dataSchema = extractEnvelopeDataSchema(outputSchema);
  if (dataSchema === undefined) return false;
  return !(dataSchema instanceof z.ZodUnknown) && !(dataSchema instanceof z.ZodAny);
}

/**
 * Returns the success `data` schema of an `EnvelopeSchema(...)` union, or `undefined` for any other
 * schema. It finds the success option by its `data` key, because the error option has none.
 */
export function extractEnvelopeDataSchema(
  outputSchema: z.ZodType,
): z.ZodType | undefined {
  if (!(outputSchema instanceof z.ZodDiscriminatedUnion)) return undefined;
  const options = outputSchema.options as ReadonlyArray<z.ZodObject<z.ZodRawShape>>;
  for (const option of options) {
    const shape = option.shape;
    if (shape !== undefined && 'data' in shape) {
      return shape.data as z.ZodType;
    }
  }
  return undefined;
}
