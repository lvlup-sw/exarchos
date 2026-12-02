export const RETIRED_RENDER_TESTS = [
  { path: 'tests/migration/batch-migration.test.ts', subject: 'src/install/build-skills/render.ts' },
  { path: 'tests/migration/delegate-migration.test.ts', subject: 'src/install/build-skills/render.ts' },
  { path: 'tests/migration/ideate-migration.test.ts', subject: 'src/install/build-skills/render.ts' },
  { path: 'tests/migration/snapshots.test.ts', subject: 'src/install/build-skills/render.ts' },
  { path: 'tests/unit/install/build-skills.acceptance.test.ts', subject: 'src/install/build-skills/call-macro.ts' },
  { path: 'tests/unit/install/placeholder-lint.test.ts', subject: 'src/install/placeholder-lint.ts' },
  { path: 'tests/unit/install/runtimes/hooks-descriptor.test.ts', subject: 'src/install/build-hooks.ts' },
  { path: 'tests/unit/runtime/runtimes/claude.test.ts', subject: 'src/install/build-skills/requires-guards.ts' },
  { path: 'tests/unit/runtime/runtimes/codex.test.ts', subject: 'src/install/build-skills/requires-guards.ts' },
  { path: 'tests/unit/runtime/runtimes/copilot.test.ts', subject: 'src/install/build-skills/requires-guards.ts' },
  { path: 'tests/unit/runtime/runtimes/opencode.test.ts', subject: 'src/install/build-skills/requires-guards.ts' },
] as const;
