import { describe, expect, it } from 'vitest';
import { migrateStrategosCatalog } from '../../tools/migrations/strategos-catalog.js';

const CATALOG = [
  '---',
  'schema-version: 3',
  'invariants:',
  '  - id: recovery',
  '    dimension: archive',
  '    axis: substrate',
  '    cost-of-load: always-load',
  '    applies-to: [src/**]',
  '    summary: "fileGlob is a source key in the old dialect."',
  '    references: []',
  '    enforcement:',
  '      mode: check',
  '      check:',
  '        all-of:',
  '          - scope: { fileGlob: "src/**" } # fileGlob comment',
  '            node:',
  '              not: { kind: grep, pattern: "fileGlob", "fileGlob": "src/store.ts" }',
  '---',
  '# Body with fileGlob spelling',
  '',
].join('\r\n');

describe('Strategos catalog conversion', () => {
  it('converts recursive keys and retains surrounding source bytes', () => {
    const result = migrateStrategosCatalog(CATALOG);
    expect(result).toEqual({
      text: CATALOG.replace('scope: { fileGlob:', 'scope: { file-glob:')
        .replace('"fileGlob": "src/store.ts"', 'file-glob: "src/store.ts"'),
      changes: 2,
    });
    expect(migrateStrategosCatalog(result.text)).toEqual({ text: result.text, changes: 0 });
  });

  it('refuses two spellings at the same node with a location', () => {
    const ambiguous = CATALOG.replace(
      'scope: { fileGlob: "src/**" }',
      'scope: { fileGlob: "src/**", file-glob: "docs/**" }',
    );
    expect(() => migrateStrategosCatalog(ambiguous))
      .toThrow(/recovery\.enforcement\.check\.all-of\[0\]\.scope: has both/);
  });

  it('checks the full migrated catalog shape before returning any edits', () => {
    expect(() => migrateStrategosCatalog(CATALOG.replace('kind: grep', 'kind: unexpected')))
      .toThrow(/invalid entry 'recovery'/);
  });
});
