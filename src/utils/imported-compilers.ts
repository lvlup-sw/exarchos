import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

const imported = new AsyncLocalStorage<ReadonlyMap<string, ReadonlySet<string>>>();

/** Install the bindings from the operator-selected store for this process. */
export function withImportedCompilers<T>(bindings: readonly {compiler: string; bundle: string}[], run: () => T): T {
  const compilers = new Map<string, Set<string>>();
  for (const { compiler, bundle } of bindings) {
    const digests = compilers.get(compiler) ?? new Set();
    digests.add(bundle);
    compilers.set(compiler, digests);
  }
  return imported.run(compilers, run);
}

export function importedNamespace(compiler?: string): string | undefined {
  return compiler && imported.getStore()?.has(compiler) ? compiler.split('-')[0] : undefined;
}

export function hasImportedBundle(compiler: string, bytes: Uint8Array): boolean {
  return imported.getStore()?.get(compiler)?.has(createHash('sha256').update(bytes).digest('hex')) ?? false;
}
