/**
 * Synchronous resolver installed before `tsx`. It sends `bun:sqlite` to the Node shim.
 */
import { registerHooks } from 'node:module';

const sqliteShim = new URL('../../../src/storage/__shims__/bun-sqlite-node.ts', import.meta.url).href;

/** @param {string} specifier */
function sqliteSpecifier(specifier) {
  return specifier === 'bun:sqlite' || specifier.startsWith('bun:sqlite?');
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (sqliteSpecifier(specifier)) {
      return nextResolve(sqliteShim, context);
    }
    return nextResolve(specifier, context);
  },
});
