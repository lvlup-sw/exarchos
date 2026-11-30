import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { withImportedCompilers } from '../contract/capsule/imported-compilers.js';
import { z } from 'zod';

const filename = 'imported-custody.json';
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const entry = z.object({
  compiler: z.string().regex(/^[a-z]{1,40}-prepare-(?:[1-9][0-9]*)(?:-vcs)?$/),
  bundle: sha256,
}).strict();
const entries = z.array(entry);
/** Only an explicit store import admits historical compiler identities. */
export function withImportedCustody<T>(stateDir: string, run: () => T): T {
  const source = path.join(stateDir, filename);
  return withImportedCompilers(existsSync(source) ? entries.parse(JSON.parse(readFileSync(source, 'utf8'))) : [], run);
}

/** Bind each historical vocabulary to the exact bundle pinned in the source event log. */
export function recordImportedCustody(reader: Database, snapshot: string): void {
  const accepted = [];
  for (const row of reader.query<{data: string; streamId: string}>('SELECT * FROM events WHERE type = ?').all('workflow.prepared')) {
    const data = JSON.parse(String(row.data));
    if (typeof data.compilerVersion !== 'string' || data.compilerVersion.startsWith('remit-')) continue;
    const candidate = entry.safeParse({ compiler: data.compilerVersion, bundle: data.bundleRefs?.[0]?.digest?.value });
    if (!candidate.success) continue;
    const { compiler, bundle } = candidate.data;
    const bytes = readFileSync(path.join(snapshot, 'run-bundles', 'sha256', bundle.slice(0, 2), bundle.slice(2)));
    if (createHash('sha256').update(bytes).digest('hex') !== bundle) throw new Error('Imported bundle digest mismatch.');
    const wire = JSON.parse(bytes.toString('utf8'));
    const namespace = compiler.split('-')[0]!;
    if (wire.capsule?.provenance?.compilerVersion !== compiler || wire.capsule?.identity?.workflowId !== row.streamId
        || wire.definition?.name !== namespace + '.' + data.workflowType || !Object.hasOwn(wire.definition, namespace)) {
      throw new Error('The imported workflow and its stored definition disagree on the compiler identity.');
    }
    accepted.push(candidate.data);
  }
  // Replace any manifest carried from an earlier import with the verified inventory.
  writeFileSync(path.join(snapshot, filename), JSON.stringify(accepted), { mode: 0o600 });
}
