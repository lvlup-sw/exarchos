// @oracle-sources: ../../../src/utils/json-schema.ts, the pinned schema dialect URIs and seeded Zod inputs in this test
/**
 * The suite checks the schema emission paths that call `zodToJsonSchema()`
 * from `src/utils/json-schema.ts`. A call site with no `target` emits the 2020-12 `$schema` URI.
 * A call with `target: 'draft-07'` keeps that target.
 */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { handleDescribe } from '../../../src/describe/handler.js';
import { resolveSchemaRef } from '../../../src/adapters/cli/schema-introspection.js';
import { TOOL_REGISTRY } from '../../../src/registry.js';
import { JSON_SCHEMA_2020_12_URI, zodToJsonSchema } from '../../../src/utils/json-schema.js';

/**
 * The draft-07 `$schema` URIs that the suite accepts, with the trailing `#` and without it.
 * The suite proves only that the wrapper keeps draft-07, so it does not pin one spelling.
 */
const DRAFT_07_URIS = new Set<string>([
  'http://json-schema.org/draft-07/schema#',
  'https://json-schema.org/draft-07/schema',
]);

describe('EmittedSchemas_Use2020_12ForAllCallSites_PerFile', () => {
  it('describe/handler.ts emits 2020-12 $schema (no explicit target)', async () => {
    const workflowTool = TOOL_REGISTRY.find((t) => t.name === 'remit');
    expect(workflowTool, 'workflow tool present in registry').toBeDefined();

    const result = await handleDescribe(
      { actions: ['feedback'] },
      workflowTool!.actions,
    );
    expect(result.success).toBe(true);

    const data = result.data as Record<string, Record<string, unknown>>;
    const schema = data.feedback.schema as Record<string, unknown>;
    expect(schema).toBeDefined();
    expect(schema.$schema).toBe(JSON_SCHEMA_2020_12_URI);
  });

  it('adapters/schema-introspection.ts emits 2020-12 $schema via resolveSchemaRef (no explicit target)', () => {
    const schema = resolveSchemaRef('feedback');
    expect(schema.$schema).toBe(JSON_SCHEMA_2020_12_URI);
  });

  /** The wrapper passes an explicit `draft-07` target to the converter and does not replace it. */
  it('the wrapper keeps an explicit draft-07 target', () => {
    const schema = zodToJsonSchema(z.object({ name: z.string() }), { target: 'draft-07' });
    expect(DRAFT_07_URIS.has(String(schema.$schema))).toBe(true);
  });
});
