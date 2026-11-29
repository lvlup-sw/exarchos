// The checked-in JSON Schema of the definition extension and the authored schema must not disagree.
//
// The bytes on disk match a fresh generation, and generation is deterministic. The serialization is canonical JSON
// with a trailing newline. The bytes compile as a JSON Schema, and the extension of each built-in definition passes it.
//
// @oracle-sources: ../../../../src/workflow/definitions/generated/exarchos-extension.schema.json, the authored built-in definition files, and the Ajv 2020 compiler which reads those bytes with no knowledge of the Zod source that emitted them

import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import { canonicalJson } from '../../../../src/contract/request-context.js';
import { BUILT_IN_WORKFLOW_TYPES, builtInDefinition } from '../../../../src/workflow/definitions/built-in.js';
import { EXTENSION_SCHEMA_FILE, serializeExtensionJsonSchema } from '../../../../src/workflow/definitions/extension-schema.js';

describe('the definition extension JSON Schema artifact', () => {
  it('ExtensionSchemaArtifact_OnDisk_MatchesAFreshGeneration', () => {
    expect(readFileSync(EXTENSION_SCHEMA_FILE, 'utf8')).toBe(serializeExtensionJsonSchema());
  });

  it('ExtensionSchemaArtifact_IsCanonicalJsonWithATrailingNewline', () => {
    const serialized = serializeExtensionJsonSchema();
    expect(serialized).toBe(serializeExtensionJsonSchema());
    expect(serialized.endsWith('\n')).toBe(true);
    expect(serialized.slice(0, -1)).toBe(canonicalJson(JSON.parse(serialized)));
  });

  /** The artifact compiles, and the extension of each built-in definition passes it. */
  it('ExtensionSchemaArtifact_EachBuiltInExtension_Validates', () => {
    const parsed: unknown = JSON.parse(readFileSync(EXTENSION_SCHEMA_FILE, 'utf8'));
    const validate = new Ajv2020({ strict: false }).compile(parsed as object);
    for (const type of BUILT_IN_WORKFLOW_TYPES) {
      expect(validate(builtInDefinition(type).exarchos), `${type}: ${JSON.stringify(validate.errors)}`).toBe(true);
    }
  });
});
