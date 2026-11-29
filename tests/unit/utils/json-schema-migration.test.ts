// @oracle-sources: ../../../src/utils/json-schema.ts, the pinned schema dialect URIs and seeded Zod inputs in this test
/**
 * The suite checks the schema emission paths that call `zodToJsonSchema()`
 * from `src/utils/json-schema.ts`. A call site with no `target` emits the 2020-12 `$schema` URI.
 * `tools/audit/gates/prefix-fingerprint/fingerprint.ts` passes `target: 'draft-07'`, and the wrapper
 * must keep that target. A different target changes the computed digest, and the digest
 * then differs from the committed `PREFIX_FINGERPRINT`.
 */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { handleDescribe } from '../../../src/describe/handler.js';
import { resolveSchemaRef } from '../../../src/adapters/cli/schema-introspection.js';
import { computePrefixFingerprint, envelopeSchemaJson } from '../../../tools/audit/gates/prefix-fingerprint/fingerprint.js';
import { EnvelopeSchema } from '../../../src/contract/schemas/envelope.js';
import { zodToJsonSchema } from '../../../src/utils/json-schema.js';
import { TOOL_REGISTRY } from '../../../src/registry.js';
import { JSON_SCHEMA_2020_12_URI } from '../../../src/utils/json-schema.js';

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
    const workflowTool = TOOL_REGISTRY.find((t) => t.name === 'exarchos_workflow');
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
    const schema = resolveSchemaRef('workflow.feedback');
    expect(schema.$schema).toBe(JSON_SCHEMA_2020_12_URI);
  });

  /**
   * The test calls the wrapper with `target: 'draft-07'` and expects a draft-07 URI.
   * It then expects `computePrefixFingerprint` to return the same SHA-256 hex digest on two calls.
   * It does not pin the digest. `tools/audit/gates/check-prefix-fingerprint.mjs` does that.
   */
  it('audit fingerprint uses draft-07 for the live MCP envelope', () => {
    const schemaJson = envelopeSchemaJson();
    const published = JSON.parse(schemaJson) as Record<string, unknown>;
    const draft07 = zodToJsonSchema(EnvelopeSchema(z.unknown()), { target: 'draft-07' });
    expect(published).toEqual(draft07);
    expect(DRAFT_07_URIS.has(String(published.$schema))).toBe(true);
    expect(computePrefixFingerprint({ schemaJson })).toBe(computePrefixFingerprint());

    const a = computePrefixFingerprint();
    const b = computePrefixFingerprint();
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
