/**
 * Regenerates the checked-in JSON Schema of the definition extension from the Zod source. Run it after an intentional
 * format change makes the drift guard fail. The change then shows as a diff that a person reads.
 *
 * Usage, from the repository root:
 *   npx tsx src/workflow/definitions/extension-schema-cli.ts
 *
 * The file write occurs only on direct invocation, not on import.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXTENSION_GENERATED_DIR, EXTENSION_SCHEMA_FILE, serializeExtensionJsonSchema } from './extension-schema.js';

/** Regenerate and write the checked-in extension JSON Schema artifact. */
export function generateExtensionSchemaArtifact(): { readonly schemaFile: string } {
  fs.mkdirSync(EXTENSION_GENERATED_DIR, { recursive: true });
  fs.writeFileSync(EXTENSION_SCHEMA_FILE, serializeExtensionJsonSchema(), 'utf8');
  return { schemaFile: EXTENSION_SCHEMA_FILE };
}

/** True when this module is the entry point of the process. */
function invokedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const { schemaFile } = generateExtensionSchemaArtifact();
  process.stdout.write(`wrote the definition extension JSON Schema: ${schemaFile}\n`);
}
