/**
 * Derives the checked-in JSON Schema of the `exarchos` extension of a workflow definition from the authored Zod source.
 * The output is canonical JSON with recursively sorted keys and a trailing newline, so repeated generation is byte-identical.
 * A diff on the artifact thus means a change of the definition format. A drift guard fails when the artifact and a fresh generation differ.
 * An author of a user definition under `.exarchos/workflows/` can validate the extension with this artifact.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from '../../contract/request-context.js';
import { zodToJsonSchema } from '../../utils/json-schema.js';
import { ExarchosExtensionSchema } from './extension.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The checked-in generated-artifact directory of the definition format. */
export const EXTENSION_GENERATED_DIR = path.resolve(HERE, 'generated');

/** The checked-in JSON Schema artifact of the definition extension. */
export const EXTENSION_SCHEMA_FILE = path.resolve(EXTENSION_GENERATED_DIR, 'exarchos-extension.schema.json');

/** The canonical, byte-stable serialization of the extension JSON Schema on disk. */
export function serializeExtensionJsonSchema(): string {
  return canonicalJson(zodToJsonSchema(ExarchosExtensionSchema)) + '\n';
}
