import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/**
 * Repository root, four directories above this module. A wrong hop count still
 * resolves to a real directory, so the check below makes a miscount fail at import.
 */
export const REPO_ROOT = resolve(HERE, '..', '..', '..', '..');

/**
 * The root `package.json`. The import-time check reads its package name, because any
 * package has a `package.json`.
 */
const ROOT_MANIFEST = resolve(REPO_ROOT, 'package.json');
if (
  !existsSync(ROOT_MANIFEST) ||
  (JSON.parse(readFileSync(ROOT_MANIFEST, 'utf8')) as { name?: string }).name !== '@lvlup-sw/remit'
) {
  throw new Error(
    `guard-inventory: REPO_ROOT resolved to ${REPO_ROOT}, which is not the repository root. ` +
      'The hop count above is wrong for this module\'s depth — every scan would run against ' +
      'the wrong tree and report an inventory of nothing.',
  );
}

/** The spec that channel 2 reads. Its `wave1Tasks` are the denominator of channel 2. */
export const SPEC_PATH = 'docs/specs/2026-08-06-internal-mechanics-overhaul.md';
/**
 * The in-repo copy of the spec, read when the planning corpus is not mounted.
 * `HISTORICAL_PATH_REWRITES` maps its `**Files:**` lists onto the current tree.
 * It is not the kill fixture of the measured-premises self-test.
 */
export const SPEC_FALLBACK = 'tools/audit/test-fixtures/measured-premises/internal-mechanics-overhaul.md';
/** The enforcer-wiring manifest, the denominator of channel 1. */
export const MANIFEST_PATH = 'tools/audit/gates/enforcer-wiring-manifest.json';
/** The scan root of channel 3. */
export const MCP_SCRIPTS_DIR = 'tools/audit/core';
/**
 * The scan roots of channel 4: the directories that hold the conformance suite.
 * Each root must exist and yield at least one guard ({@link scanGuardSuiteRoots}).
 * A wrong entry then fails the build and does not silently shrink the inventory.
 */
export const GUARD_SUITE_ROOTS: readonly string[] = Object.freeze([
  'tools/conformance/src',
  'src/workflow/policy',
  'src/architecture',
  /**
   * The agent-dispatch censuses. Channel 4 finds them from the tree, so a spec path
   * that stops resolving does not hide them.
   */
  'src/runtime/agents',
]);

/**
 * Prefix rewrites from old paths onto the current tree, tried longest prefix first.
 * A frozen spec cites the paths of its date, so the lookup changes and the spec does not.
 * `GuardInventory_HistoricalPathRewrites_AllResolve` checks that each target exists.
 */
export const HISTORICAL_PATH_REWRITES: readonly (readonly [string, string])[] = Object.freeze([
  ['src/output-schema-vacuity-allowlist.ts', 'tools/conformance/src/output-schema-vacuity-allowlist.ts'],
  ['servers/remit-mcp/src/output-schema-vacuity-allowlist.ts', 'tools/conformance/src/output-schema-vacuity-allowlist.ts'],
  ['src/architecture/adapter-ownership-seam.ts', 'tools/conformance/src/censuses/adapter-ownership-seam.ts'],
  ['servers/remit-mcp/src/architecture/adapter-ownership-seam.ts', 'tools/conformance/src/censuses/adapter-ownership-seam.ts'],
  ['src/architecture/audit-delivery-closure.ts', 'tools/conformance/src/censuses/audit-delivery-closure.ts'],
  ['servers/remit-mcp/src/architecture/audit-delivery-closure.ts', 'tools/conformance/src/censuses/audit-delivery-closure.ts'],
  ['src/architecture/effect-port-seam.ts', 'tools/conformance/src/censuses/effect-port-seam.ts'],
  ['servers/remit-mcp/src/architecture/effect-port-seam.ts', 'tools/conformance/src/censuses/effect-port-seam.ts'],
  ['src/architecture/layer-boundaries-seam.ts', 'tools/conformance/src/censuses/layer-boundaries-seam.ts'],
  ['servers/remit-mcp/src/architecture/layer-boundaries-seam.ts', 'tools/conformance/src/censuses/layer-boundaries-seam.ts'],
  ['src/architecture/sdk-generation-seam.ts', 'tools/conformance/src/censuses/sdk-generation-seam.ts'],
  ['servers/remit-mcp/src/architecture/sdk-generation-seam.ts', 'tools/conformance/src/censuses/sdk-generation-seam.ts'],
  ['src/architecture/vocabulary-lint.ts', 'tools/conformance/src/censuses/vocabulary-lint.ts'],
  ['servers/remit-mcp/src/architecture/vocabulary-lint.ts', 'tools/conformance/src/censuses/vocabulary-lint.ts'],
  ['src/architecture/vocabulary-lint-cli.ts', 'tools/conformance/src/censuses/vocabulary-lint-cli.ts'],
  ['servers/remit-mcp/src/architecture/vocabulary-lint-cli.ts', 'tools/conformance/src/censuses/vocabulary-lint-cli.ts'],
  ['src/verbs/gates/gate-ownership-census.ts', 'tools/conformance/src/censuses/gate-ownership-census.ts'],
  ['servers/remit-mcp/src/verbs/gates/gate-ownership-census.ts', 'tools/conformance/src/censuses/gate-ownership-census.ts'],
  ['src/workflow/admission/remediation-purity.ts', 'tools/conformance/src/censuses/remediation-purity.ts'],
  ['servers/remit-mcp/src/workflow/admission/remediation-purity.ts', 'tools/conformance/src/censuses/remediation-purity.ts'],
  ['src/architecture/audit-delivery-closure.data.ts', 'src/workflow/policy/audit-delivery-closure.data.ts'],
  ['servers/remit-mcp/src/architecture/audit-delivery-closure.data.ts', 'src/workflow/policy/audit-delivery-closure.data.ts'],
  ['src/architecture/audit-prompt.ts', 'src/workflow/policy/audit-prompt.ts'],
  ['servers/remit-mcp/src/architecture/audit-prompt.ts', 'src/workflow/policy/audit-prompt.ts'],
  ['src/architecture/catalog-merge.ts', 'src/workflow/policy/catalog-merge.ts'],
  ['servers/remit-mcp/src/architecture/catalog-merge.ts', 'src/workflow/policy/catalog-merge.ts'],
  ['src/architecture/catalog-sources.ts', 'src/workflow/policy/catalog-sources.ts'],
  ['servers/remit-mcp/src/architecture/catalog-sources.ts', 'src/workflow/policy/catalog-sources.ts'],
  ['src/architecture/check-evaluator.ts', 'src/workflow/policy/check-evaluator.ts'],
  ['servers/remit-mcp/src/architecture/check-evaluator.ts', 'src/workflow/policy/check-evaluator.ts'],
  ['src/architecture/check-pattern.ts', 'src/workflow/policy/check-pattern.ts'],
  ['servers/remit-mcp/src/architecture/check-pattern.ts', 'src/workflow/policy/check-pattern.ts'],
  ['src/architecture/invariant-schema.ts', 'src/workflow/policy/invariant-schema.ts'],
  ['servers/remit-mcp/src/architecture/invariant-schema.ts', 'src/workflow/policy/invariant-schema.ts'],
  ['src/architecture/invariants-loader.ts', 'src/workflow/policy/invariants-loader.ts'],
  ['servers/remit-mcp/src/architecture/invariants-loader.ts', 'src/workflow/policy/invariants-loader.ts'],
  ['src/architecture/project-catalog.ts', 'src/workflow/policy/project-catalog.ts'],
  ['servers/remit-mcp/src/architecture/project-catalog.ts', 'src/workflow/policy/project-catalog.ts'],
  ['src/architecture/resolve-effective-catalog.ts', 'src/workflow/policy/resolve-effective-catalog.ts'],
  ['servers/remit-mcp/src/architecture/resolve-effective-catalog.ts', 'src/workflow/policy/resolve-effective-catalog.ts'],
  ['src/architecture/sdlc-catalog.ts', 'src/workflow/policy/sdlc-catalog.ts'],
  ['servers/remit-mcp/src/architecture/sdlc-catalog.ts', 'src/workflow/policy/sdlc-catalog.ts'],
  ['servers/remit-mcp/src/agents/', 'src/runtime/agents/'],
  ['servers/remit-mcp/src/workspace/', 'src/runtime/workspace/'],
  ['servers/remit-mcp/src/capabilities/', 'src/workflow/capabilities/'],
  ['servers/remit-mcp/src/channel/', 'src/adapters/channel/'],
  ['servers/remit-mcp/src/test-helpers/', 'tools/test-helpers/'],
  ['servers/remit-mcp/src/evals/', 'tools/evals/'],
  ['servers/remit-mcp/scripts/', 'tools/audit/core/'],
  ['servers/remit-mcp/test/', 'tests/core/'],
  ['servers/remit-mcp/src/', 'src/'],
  ['servers/remit-mcp/', ''],
  ['scripts/core/', 'tools/audit/core/'],
  ['scripts/lib/', 'tools/audit/lib/'],
  ['scripts/audit/', 'tools/audit/'],
  ['scripts/__fixtures__/', 'tools/audit/__fixtures__/'],
  ['scripts/__shims__/', 'tools/audit/__shims__/'],
  ['scripts/test-fixtures/', 'tools/audit/test-fixtures/'],
  ['scripts/tsconfig-strictness/', 'tools/audit/tsconfig-strictness/'],
  /**
   * The flat files under `scripts/` are in `tools/audit/gates/` or `tools/release/`. The
   * stable sort keeps this order, and `resolveHistoricalPath` returns the first that exists.
   */
  ['scripts/', 'tools/audit/gates/'],
  ['scripts/', 'tools/release/'],
] as const);

const REWRITES_LONGEST_FIRST = [...HISTORICAL_PATH_REWRITES].sort((a, b) => b[0].length - a[0].length);

/**
 * Resolves a path that the spec cites against the current tree. It tries the path
 * as written first. When nothing exists, it returns the original as unresolved.
 */
export function resolveHistoricalPath(file: string, exists: (p: string) => boolean): string {
  if (exists(file)) return file;
  for (const [from, to] of REWRITES_LONGEST_FIRST) {
    if (!file.startsWith(from)) continue;
    const candidate = to + file.slice(from.length);
    if (exists(candidate)) return candidate;
  }
  return file;
}
