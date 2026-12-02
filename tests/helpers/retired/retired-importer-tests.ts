/** Suites for modules removed by the importer gate and time-travel inspect. */
export const RETIRED_IMPORTER_MODULE_TESTS = [
  { path: 'tests/scripts/generate-legacy-skill-hashes.test.ts', subject: 'tools/release/generate-legacy-skill-hashes.mjs' },
  { path: 'tests/unit/events/event-declarations.test.ts', subject: 'src/events/event-declarations.ts' },
  { path: 'tests/unit/install/manifest/loader.test.ts', subject: 'src/install/manifest/loader.ts' },
  { path: 'tests/unit/install/operations/atomic-json.test.ts', subject: 'src/install/operations/atomic-json.ts' },
  { path: 'tests/unit/install/operations/config.test.ts', subject: 'src/install/operations/config.ts' },
  { path: 'tests/unit/install/operations/copy.test.ts', subject: 'src/install/operations/copy.ts' },
  { path: 'tests/unit/install/operations/settings.test.ts', subject: 'src/install/operations/settings.ts' },
  { path: 'tests/unit/install/operations/symlink.test.ts', subject: 'src/install/operations/symlink.ts' },
  { path: 'tests/unit/install/wizard/display.test.ts', subject: 'src/install/wizard/display.ts' },
  { path: 'tests/unit/install/wizard/prerequisites.test.ts', subject: 'src/install/wizard/prerequisites.ts' },
  { path: 'tests/unit/install/wizard/prompts.test.ts', subject: 'src/install/wizard/prompts.ts' },
  { path: 'tests/unit/install/wizard/wizard.test.ts', subject: 'src/install/wizard/wizard.ts' },
  { path: 'tests/unit/projections/bisect.test.ts', subject: 'src/projections/bisect.ts' },
  { path: 'tests/unit/projections/gwt.test.ts', subject: 'src/projections/gwt.ts' },
  { path: 'tests/unit/projections/quality/skill-example-validator.test.ts', subject: 'src/projections/quality/skill-example-validator.ts' },
  { path: 'tests/unit/runtime/command-shim-emitter.test.ts', subject: 'src/runtime/command-shim-emitter.ts' },
  { path: 'tests/unit/utils/imported-compiler-custody.test.ts', subject: 'src/utils/imported-compilers.ts' },
  { path: 'tests/unit/workflow/depth-proposal.test.ts', subject: 'src/workflow/depth-proposal.ts' },
] as const;

/** The importer gate remains, but it no longer recognizes reservations. */
export const RETIRED_RESERVED_IMPORTER_TEST = {
  path: 'tests/architecture/reserved-module-importers.test.ts',
  subject: 'tools/audit/gates/check-module-intent.mjs',
} as const;

export function acceptsModuleReservations(source: string): boolean {
  return /\bRESERVED\s*\(|\bALLOWLIST_CLASSES\b/u.test(source);
}
