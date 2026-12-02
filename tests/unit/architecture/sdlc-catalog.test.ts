// Tests for the SDLC consumer catalog that the plugin ships. The catalog is on by default.
// The source declares the catalog inline, and `parseInvariantEntries` validates it, as it validates the dev catalog.

import { describe, it, expect } from 'vitest';
import { loadSdlcCatalog } from '../../../src/workflow/policy/sdlc-catalog.js';
import { parseInvariantEntries } from '../../../src/workflow/policy/invariants-loader.js';

describe('SDLC-* consumer catalog (#1467)', () => {
  it('loadSdlcCatalog_returnsTwoDeterministicChecks', () => {
    const entries = loadSdlcCatalog();
    expect(entries).toHaveLength(2);
    const ids = entries.map((e) => e.id).sort();
    expect(ids).toEqual(['SDLC-2', 'SDLC-3']);
    for (const e of entries) {
      expect(e.enforcement?.mode).toBe('check');
      expect(e.integrityClass).toBe('sdlc');
    }
  });

  it('loadSdlcCatalog_everyEntry_axisSubstrateWorkflowAffinityExcludesDiscovery', () => {
    for (const e of loadSdlcCatalog()) {
      expect(e.axis).toBe('substrate');
      expect(e.workflowAffinity).toBeDefined();
      expect(e.workflowAffinity).not.toContain('discovery');
    }
  });

  it('loadSdlcCatalog_includesAnIntegrationEvidenceCheck', () => {
    expect(loadSdlcCatalog().find(entry => entry.id === 'SDLC-2')?.enforcement).toEqual({
      mode: 'check',
      check: { evidence: 'integration-suite-passed' },
    });
  });

  /**
   * The strict enforcement schema rejects an entry with an embedded executable field.
   * As a result, the inline catalog stays declarative.
   */
  it('sdlcEntries_embeddedExecutable_failsStrictSchemaAtParse', () => {
    const malformed = [
      {
        id: 'SDLC-9',
        dimension: 'malformed',
        axis: 'substrate',
        'cost-of-load': 'always-load',
        'integrity-class': 'sdlc',
        'applies-to': ['x'],
        summary: 's',
        references: ['r'],
        enforcement: {
          mode: 'check',
          check: { kind: 'grep', pattern: 'x', script: 'rm -rf /' },
        },
      },
    ];
    expect(() => parseInvariantEntries(malformed)).toThrow();
  });
});
