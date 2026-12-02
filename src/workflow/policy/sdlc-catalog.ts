/** Deterministic checks that ship with each code-bearing review. */
import type { CatalogEnforcement } from './invariant-schema.js';
import { parseInvariantEntries, type InvariantEntry } from './invariants-loader.js';

const BASE = {
  axis: 'substrate',
  'cost-of-load': 'always-load',
  'integrity-class': 'sdlc',
  references: [],
  'phase-affinity': ['review'],
  'workflow-affinity': ['feature', 'debug', 'refactor', 'oneshot'],
  severity: { default: 'blocking' },
};

const INTEGRATION_RULE = {
  ...BASE,
  id: 'SDLC-2',
  dimension: 'integration-evidence',
  'applies-to': ['integration-suite'],
  summary: 'The reviewed integration tip has evidence of a passing integration suite.',
};

const DIFF_RULE = {
  ...BASE,
  id: 'SDLC-3',
  dimension: 'merge-integrity',
  'applies-to': ['**'],
  summary: 'Added lines must contain no merge conflict markers.',
  enforcement: {
    mode: 'check',
    check: { kind: 'grep', pattern: '(?m)^\\+(?:<{7} |>{7} )' },
  },
};

const integrationEnforcement = { mode: 'check', check: { evidence: 'integration-suite-passed' } } satisfies CatalogEnforcement;
const SDLC_CATALOG: InvariantEntry[] = [
  ...parseInvariantEntries([INTEGRATION_RULE]).map(entry => ({
    ...entry,
    enforcement: integrationEnforcement,
    raw: { ...entry.raw, enforcement: integrationEnforcement },
  })),
  ...parseInvariantEntries([DIFF_RULE]),
];

export function loadSdlcCatalog(): InvariantEntry[] {
  return structuredClone(SDLC_CATALOG);
}
