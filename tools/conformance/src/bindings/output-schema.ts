/**
 * Bindings for the `outputSchema` vacuity census. Its three subjects are the tool registry, the
 * envelope walker and the totality predicate.
 *
 * It has no production importer by design, because it binds an instrument that governs the tool
 * registry. Its consumer is the census test, which holds the vacuity rule. Delete it with the
 * census.
 *
 * `registry.ts` is a declaration store, so this module must not import a contract module
 * (`contract/declaration.ts`, `contract/declaration-seam.ts`).
 */
import { TOOL_REGISTRY } from '../../../../src/registry.js';
import { extractEnvelopeDataSchema } from '../../../../src/verbs/worktree/schemas.js';
import { acceptsEveryValue } from '../../../../src/contract/schemas/schema-totality.js';
import {
  censusOutputSchemas,
  type CensusableTool,
  type OutputSchemaCensusReport,
  type OutputSchemaPorts,
} from '../output-schema-census.js';

/** The shipped envelope walker and totality predicate, as ports. */
export const OUTPUT_SCHEMA_PORTS: OutputSchemaPorts = Object.freeze({
  extractEnvelopeData: extractEnvelopeDataSchema,
  acceptsEveryValue,
});

/** The vacuity census over the live registry. */
export function censusLiveOutputSchemas(
  tools: readonly CensusableTool[] = TOOL_REGISTRY,
): OutputSchemaCensusReport {
  return censusOutputSchemas(tools, OUTPUT_SCHEMA_PORTS);
}
