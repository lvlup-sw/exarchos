/**
 * The test inventory that each test move reconciles against.
 *
 * `tsc` and the runner catch a test file that breaks. They do not catch a file that a stale
 * include glob drops, because a suite that does not run reports nothing.
 *
 * The identity of a case is `(suite path within the file, test name, runner)`. The file path
 * is metadata. An identity that holds the path changes on each move, which invalidates the
 * whole oracle.
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { RETIRED_RENDER_TESTS } from '../helpers/retired/retired-render-tests.js';
import { RETIRED_STAGE_TESTS } from '../helpers/retired/retired-stage-tests.js';
import {
  RETIRED_EVENT_MODULE_TESTS, RETIRED_EVENT_TYPE_TESTS, liveRetiredEventTypes,
} from '../helpers/retired/retired-event-tests.js';
import {
  acceptsModuleReservations, RETIRED_IMPORTER_MODULE_TESTS, RETIRED_RESERVED_IMPORTER_TEST,
} from '../helpers/retired/retired-importer-tests.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

type Case = { suite: string; name: string; dynamic: boolean };
type FileEntry = { file: string; runner: string; cases: Case[] };

type Inventory = {
  identity: string;
  countingSemantics: string;
  totals: {
    testFiles: number;
    parsedFiles: number;
    shellFiles: number;
    cases: number;
    dynamicTitles: number;
    unparseableFiles: number;
  };
  unparseable: string[];
  relocations: { from: string; to: string }[];
  files: Record<string, FileEntry>;
};

type Reconciliation = {
  originCommit: string;
  originIds: number;
  currentIds: number;
  renames: { from: string; fromFile: string; to: string; toFile: string; similarity: number }[];
};

const inventory = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'tools/audit/test-inventory-baseline.json'), 'utf8'),
) as Inventory;

/**
 * The one-time audit of the original capture against the consolidated tree. It records each
 * renamed case.
 */
const reconciliation = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'tools/audit/test-inventory-reconciliation.json'), 'utf8'),
) as Reconciliation;

const fileEntries = Object.values(inventory.files);

/** The id used for reconciliation — deliberately free of the file path. */
const idOf = (entry: FileEntry, c: Case): string => `${entry.runner}::${c.suite}::${c.name}`;

/** The pattern for what the inventory counts as a test file. */
const IS_TEST_FILE = /\.(test|spec|bench)\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$|\.test\.sh$/;

/**
 * The test files that git tracks. Discovery reads the tracked files by extension and uses no
 * runner glob, because a stale glob drops files with no error.
 */
async function trackedTestFiles(): Promise<string[]> {
  return (
    await execFileAsync('git', ['ls-files', '-z'], {
      cwd: REPO_ROOT,
    })
  )
    .split('\0')
    .filter((rel) => IS_TEST_FILE.test(rel));
}

/**
 * Returns the baseline paths that are lost. A path is accounted for when git tracks it, or
 * when its relocation chain ends at a tracked path. The check and its kill probe both call
 * this function, so the probe cannot pass while the check is broken.
 *
 * The relocation ledger is append-only: a file that moves twice has two entries. Thus the
 * walk follows each hop to the end of the chain. The `seen` set stops the walk on a cycle,
 * which a ledger can hold by mistake.
 */
function unaccountedFor(
  baselinePaths: readonly string[],
  current: ReadonlySet<string>,
  relocations: readonly { from: string; to: string }[],
): string[] {
  const relocated = new Map(relocations.map((r) => [r.from, r.to]));

  const resolve = (start: string): string => {
    let at = start;
    const seen = new Set<string>([at]);
    for (;;) {
      const next = relocated.get(at);
      if (next === undefined || seen.has(next)) return at;
      seen.add(next);
      at = next;
    }
  };

  return baselinePaths.filter((rel) => {
    if (current.has(rel)) return false;
    return !current.has(resolve(rel));
  });
}

/**
 * The roots that the test consolidation emptied. `task` labels the move that emptied each
 * root. Each root must hold zero tracked test files, and each test that started in it must
 * reconcile. The match is by prefix, because `docs/evals` is a subtree and not a top-level
 * root.
 */
const FORMER_TEST_ROOTS: ReadonlyArray<{ prefix: string; task: string }> = [
  { prefix: 'src/', task: '030' },
  { prefix: 'scripts/', task: '031' },
  { prefix: 'test/', task: '032' },
  { prefix: 'benchmarks/', task: '033' },
  { prefix: 'docs/evals/', task: '033' },
  /**
   * `eslint-rules/` and `renovate-config/` moved into `tools/`. `migrations/` moved with them
   * and is absent from this list. It held no test file, so it has no ledger entry, and an
   * entry here fails the empty-denominator check.
   */
  { prefix: 'eslint-rules/', task: '036' },
  { prefix: 'renovate-config/', task: '036' },
];


/**
 * Test files whose subject modules were removed. A row fails if its test path returns
 * or its source module still exists. Tests of removed event types are checked separately.
 */
const RETIRED_TEST_FILES: ReadonlyArray<{ path: string; subject: string }> = [
  ...RETIRED_RENDER_TESTS,
  { path: 'tests/acceptance/effect-carrier-compile-gate.test.ts', subject: 'src/dispatch/core/effect-carrier.ts' },
  { path: 'tests/acceptance/effect-plan-teeth-kill-probes.test.ts', subject: 'src/dispatch/core/effect-carrier.ts' },
  { path: 'tests/unit/dispatch/core/effect-carrier.test.ts', subject: 'src/dispatch/core/effect-carrier.ts' },
  { path: 'tests/unit/architecture/contract-seam-doc.test.ts', subject: 'tools/conformance/src/contract-seam.ts' },
  { path: 'tools/conformance/src/contract-seam.test.ts', subject: 'tools/conformance/src/contract-seam.ts' },
  { path: 'tests/unit/projections/telemetry/middleware.test.ts', subject: 'src/projections/telemetry/middleware.ts' },
  { path: 'tests/unit/projections/telemetry/trace-writer.test.ts', subject: 'src/projections/telemetry/trace-writer.ts' },
  { path: 'tests/unit/projections/telemetry/auto-correction.test.ts', subject: 'src/projections/telemetry/auto-correction.ts' },
  { path: 'tests/unit/projections/telemetry/benchmarks/integration.test.ts', subject: 'src/projections/telemetry/middleware.ts' },
  { path: 'tests/unit/projections/telemetry/constants.test.ts', subject: 'src/projections/telemetry/constants.ts' },
  { path: 'tests/unit/verbs/gates/check-event-emissions.test.ts', subject: 'src/verbs/gates/check-event-emissions.ts' },
  { path: 'tests/unit/workflow/definitions/phase-events-derivations.test.ts', subject: 'src/verbs/gates/check-event-emissions.ts' },
  { path: 'tests/unit/runtime/extensions/admission.test.ts', subject: 'src/runtime/extensions/admission.ts' },
  { path: 'tests/unit/runtime/extensions/isolation.test.ts', subject: 'src/runtime/extensions/isolation.ts' },
  { path: 'tests/unit/runtime/extensions/manifest.test.ts', subject: 'src/runtime/extensions/manifest.ts' },
  { path: 'tests/unit/runtime/extensions/quota.test.ts', subject: 'src/runtime/extensions/quota.ts' },
  { path: 'tests/unit/runtime/extensions/revocation.test.ts', subject: 'src/runtime/extensions/revocation.ts' },
  { path: 'tests/unit/runtime/extensions/version-ledger.test.ts', subject: 'src/runtime/extensions/version-ledger.ts' },
  { path: 'tests/unit/install/friction-signal.test.ts', subject: 'src/install/friction-signal.ts' },
  { path: 'tests/integration/elicitation-roundtrip.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/index.slim-registration.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/core/process/compiled-binary-mcp.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/claude-code-mcp-registration.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/cli-parity.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/mcp-reviewer-capability-grant.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/tools-list-2020-12.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/tools-list-golden.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/integration/tools-list.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/process/cli/mcp-start-stop.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/process/mcp-client-defaults.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/adapters/cli/hooks.test.ts', subject: 'src/adapters/cli/hooks.ts' },
  { path: 'tests/unit/adapters/mcp/mcp.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/adapters/mcp/output-validation.bench.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/install/build-hooks.test.ts', subject: 'src/install/build-hooks.ts' },
  { path: 'tests/unit/install/hooks-guard.test.ts', subject: 'src/install/hooks-guard.ts' },
  { path: 'tests/unit/install/hooks-validation.test.ts', subject: 'hooks/hooks.json' },
  { path: 'tests/unit/install/operations/hooks-config.test.ts', subject: 'hooks/hooks.json' },
  { path: 'tests/unit/lifecycle/session-end.test.ts', subject: 'src/lifecycle/session-end.ts' },
  { path: 'tests/unit/lifecycle/session-start.test.ts', subject: 'src/lifecycle/session-start.ts' },
  { path: 'tests/unit/lifecycle/subagent-stop.test.ts', subject: 'src/lifecycle/subagent-stop.ts' },
  { path: 'tests/unit/lifecycle/verify-worktree-boundary.test.ts', subject: 'src/lifecycle/verify-worktree-boundary.ts' },
  { path: 'tests/unit/mcp/notifications.test.ts', subject: 'src/mcp/notifications.ts' },
  { path: 'tests/unit/projections/session/manifest.test.ts', subject: 'src/projections/session/manifest.ts' },
  { path: 'tests/unit/projections/task-store/seam.test.ts', subject: 'src/projections/task-store/attach.ts' },
  { path: 'tests/unit/registration-parity.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/storage/lifecycle-atomic.test.ts', subject: 'src/storage/lifecycle.ts' },
  { path: 'tests/unit/storage/lifecycle-sqlite.test.ts', subject: 'src/storage/lifecycle.ts' },
  { path: 'tests/unit/storage/lifecycle.no-jsonl-comments.test.ts', subject: 'src/storage/lifecycle.ts' },
  { path: 'tests/unit/storage/lifecycle.test.ts', subject: 'src/storage/lifecycle.ts' },
  { path: 'tests/unit/testgen/transport-parity.test.ts', subject: 'src/testgen/adapters/mcp.ts' },
  { path: 'tests/unit/storage/sidecar-merger.test.ts', subject: 'src/storage/sidecar-merger.ts' },
  { path: 'tests/unit/storage/sidecar-scheduler.test.ts', subject: 'src/storage/sidecar-scheduler.ts' },
  { path: 'tests/unit/verbs/doctor/checks/agent-mcp-registered.test.ts', subject: 'src/verbs/doctor/checks/agent-mcp-registered.ts' },
  { path: 'tests/unit/verbs/init/writers/copilot.test.ts', subject: 'hooks/hooks.json' },
  { path: 'tests/unit/verbs/init/writers/cursor.test.ts', subject: 'hooks/hooks.json' },
  { path: 'tests/unit/verbs/onboard/mcp-supply-chain-launch.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/verbs/worktree/boundary.regression.test.ts', subject: 'src/lifecycle/verify-worktree-boundary.ts' },
  { path: 'tests/unit/workflow/index.test.ts', subject: 'src/adapters/mcp/mcp.ts' },
  { path: 'tests/unit/ndjson/heartbeat.test.ts', subject: 'src/ndjson/heartbeat.ts' },
  { path: 'tests/unit/workflow/circuit-breaker.test.ts', subject: 'src/workflow/circuit-breaker.ts' },
  { path: 'tests/unit/workflow/phase-skip.test.ts', subject: 'src/workflow/phase-skip.ts' },
  { path: 'tests/unit/workflow/phase-skip-integration.test.ts', subject: 'src/workflow/phase-skip.ts' },
  { path: 'tests/core/scripts/guard-input-audit.test.ts', subject: 'tools/audit/core/guard-input-audit.ts' },
  { path: 'tests/core/scripts/guard-input-preview-outcomes.test.ts', subject: 'tools/audit/core/guard-input-audit.ts' },
  { path: 'tests/unit/config/register.test.ts', subject: 'src/config/register.ts' },
  { path: 'tests/unit/config/validation.test.ts', subject: 'src/config/validation.ts' },
  { path: 'tests/unit/projections/guard-input/compare.test.ts', subject: 'src/projections/guard-input/compare.ts' },
  { path: 'tests/unit/projections/guard-input/corpus-agreement.test.ts', subject: 'src/projections/guard-input/compare.ts' },
  { path: 'tests/unit/workflow/admission/bootstrap-attempts.test.ts', subject: 'src/workflow/admission/bootstrap-attempts.ts' },
  { path: 'tests/unit/workflow/admission/corpus-legacy-baseline.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/admission/cutover-auto-export.test.ts', subject: 'src/workflow/admission/cutover-auto-export.ts' },
  { path: 'tests/unit/workflow/admission/cutover-gate.test.ts', subject: 'src/workflow/admission/cutover-gate.ts' },
  { path: 'tests/unit/workflow/admission/decision-explanation.test.ts', subject: 'src/workflow/admission/decision-explanation.ts' },
  { path: 'tests/unit/workflow/admission/legacy-guard-parity.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/admission/live-shadow-observer.test.ts', subject: 'src/workflow/admission/live-shadow-observer.ts' },
  { path: 'tests/unit/workflow/admission/reassessment.test.ts', subject: 'src/workflow/admission/reassessment.ts' },
  { path: 'tests/unit/workflow/admission/remediation.test.ts', subject: 'src/workflow/admission/remediation.ts' },
  { path: 'tests/unit/workflow/admission/shadow-decision.test.ts', subject: 'src/workflow/admission/shadow-decision.ts' },
  { path: 'tests/unit/workflow/admission/transition-command.test.ts', subject: 'src/workflow/admission/transition-command.ts' },
  { path: 'tests/unit/workflow/admission/workflow-builder-parity.test.ts', subject: 'src/workflow/admission/workflow-builder.ts' },
  { path: 'tests/unit/workflow/admission/workflow-builder.test.ts', subject: 'src/workflow/admission/workflow-builder.ts' },
  { path: 'tests/unit/workflow/definitions/built-in-golden.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/definitions/derive-machine.test.ts', subject: 'src/workflow/hsm-definitions.ts' },
  { path: 'tests/unit/workflow/guard-classification.test.ts', subject: 'src/workflow/hsm-definitions.ts' },
  { path: 'tests/unit/workflow/guards.artifact.test.ts', subject: 'src/workflow/guards.ts' },
  { path: 'tests/unit/workflow/guards.legacy.test.ts', subject: 'src/workflow/guards.ts' },
  { path: 'tests/unit/workflow/guards.suggestion.test.ts', subject: 'src/workflow/guards.ts' },
  { path: 'tests/unit/workflow/guards.test.ts', subject: 'src/workflow/guards.ts' },
  { path: 'tests/unit/workflow/hsm-definitions.kind.test.ts', subject: 'src/workflow/hsm-definitions.ts' },
  { path: 'tests/unit/workflow/implement-reachability.test.ts', subject: 'src/workflow/hsm-definitions.ts' },
  { path: 'tests/unit/workflow/playbooks.property.test.ts', subject: 'src/workflow/playbooks.ts' },
  { path: 'tests/unit/workflow/playbooks.suggestion.test.ts', subject: 'src/workflow/playbooks.ts' },
  { path: 'tests/unit/workflow/playbooks.test.ts', subject: 'src/workflow/playbooks.ts' },
  { path: 'tests/unit/workflow/reconcile-from-events.test.ts', subject: 'src/workflow/state-store.ts' },
  { path: 'tests/unit/workflow/retirement/retirement-safety.test.ts', subject: 'src/workflow/retirement/retirement-safety.ts' },
  { path: 'tests/unit/workflow/state-machine.legacy.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/state-machine.property.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/state-machine.test.ts', subject: 'src/workflow/state-machine.ts' },
  { path: 'tests/unit/workflow/topology/loader.dr7-removal.test.ts', subject: 'src/workflow/topology/loader.ts' },
  { path: 'tests/unit/workflow/topology/loader.test.ts', subject: 'src/workflow/topology/loader.ts' },
  { path: 'tests/unit/workflow/topology/phase-contract.acceptance.test.ts', subject: 'src/workflow/topology/phase-contract.ts' },
  { path: 'tests/unit/workflow/topology/phase-contract.test.ts', subject: 'src/workflow/topology/phase-contract.ts' },
  { path: 'tests/unit/projections/rehydration/chaos.test.ts', subject: 'src/projections/rehydration/reducer.ts' },
  { path: 'tests/unit/projections/rehydration/reducer.test.ts', subject: 'src/projections/rehydration/reducer.ts' },
  { path: 'tests/unit/projections/rehydration/schema.test.ts', subject: 'src/projections/rehydration/schema.ts' },
  { path: 'tests/unit/projections/rehydration/serialize.test.ts', subject: 'src/projections/rehydration/serialize.ts' },
  { path: 'tests/unit/projections/rehydration/upgrade.test.ts', subject: 'src/projections/rehydration/upgrade.ts' },
  { path: 'tests/unit/projections/clone-extraction-fold.regression.test.ts', subject: 'src/projections/rehydration/reducer.ts' },
  { path: 'tests/unit/projections/next-action/reducer.test.ts', subject: 'src/projections/next-action/reducer.ts' },
  { path: 'tests/unit/projections/shared/task-status-fold.test.ts', subject: 'src/projections/shared/task-status-fold.ts' },
  { path: 'tests/unit/next-action.test.ts', subject: 'src/next-action.ts' },
  { path: 'tests/unit/next-actions-from-result.test.ts', subject: 'src/next-actions-from-result.ts' },
  { path: 'tests/integration/next-actions-round-trip.test.ts', subject: 'src/next-actions-computer.ts' },
  { path: 'tests/scripts/audit/check-no-duplicate-suites.test.ts', subject: 'tools/audit/check-no-duplicate-suites.mjs' },
  { path: 'tests/scripts/audit/consolidate-suite.test.ts', subject: 'tools/audit/consolidate-suite.mjs' },
  { path: 'tests/scripts/audit/manifest-gate-ci.test.ts', subject: 'tools/audit/manifest-gate-ci.mjs' },
  { path: 'tests/unit/config/loader.test.ts', subject: 'src/config/loader.ts' },
  { path: 'tests/unit/config/guards.test.ts', subject: 'src/config/guards.ts' },
  { path: 'tests/unit/hooks/config-hooks.test.ts', subject: 'src/hooks/config-hooks.ts' },
  { path: 'tests/unit/hooks/config-hooks-integration.test.ts', subject: 'src/hooks/config-hooks.ts' },
  { path: 'tests/unit/events/composite-hooks.test.ts', subject: 'src/hooks/config-hooks.ts' },
  { path: 'tests/scripts/check-mutation-gate.test.sh', subject: 'tools/audit/gates/check-mutation-gate.mjs' },
  { path: 'tests/unit/verbs/stryker-adapter.smoke.test.ts', subject: 'tools/audit/core/stryker-adapter.mjs' },
  { path: 'tests/unit/verbs/gates/mutation-adequacy.test.ts', subject: 'src/verbs/gates/mutation-adequacy.ts' },
  { path: 'tests/unit/verbs/gates/mutation-adequacy.report.test.ts', subject: 'src/verbs/gates/mutation-adequacy.ts' },
  { path: 'tests/unit/verbs/gates/mutation-adequacy.characterization.test.ts', subject: 'src/verbs/gates/mutation-adequacy.ts' },
  { path: 'tests/unit/config/mutation-diff-scope.test.ts', subject: 'src/config/mutation-diff-scope.ts' },
  { path: 'tests/integration/1928-verifier-protocol.test.ts', subject: 'src/runtime/verification-host/claims.ts' },
  { path: 'tests/process/1928-verifier-binary.test.ts', subject: 'src/runtime/verification-host/main.ts' },
  { path: 'tests/process/1928-host-recovery.test.ts', subject: 'src/runtime/verification-host/adequacy.ts' },
  { path: 'tests/unit/dispatch/core/verifier-client.test.ts', subject: 'src/dispatch/core/verifier-client.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.test.ts', subject: 'src/verbs/gates/test-adequacy.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.false-advisory.test.ts', subject: 'src/verbs/gates/test-adequacy.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.handler.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.integration.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.parity.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.production-path.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/unit/verbs/gates/test-adequacy.toolchain-globs.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/unit/verbs/gates/kill-probe-profile.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/acceptance/kill-probe-base.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/acceptance/kill-probe-profile.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/integration/1928-hosted-adequacy.test.ts', subject: 'src/verbs/gates/test-adequacy-handler.ts' },
  { path: 'tests/core/types/run-outcome.type-test.ts', subject: 'src/verbs/gates/test-adequacy.ts' },
  { path: 'tests/unit/adapters/cli/cli-launcher.test.ts', subject: 'src/runtime/launcher/harness-entry.ts' },
  { path: 'tests/process/1928-launch-ownership.test.ts', subject: 'src/runtime/launcher/harness-entry.ts' },
  { path: 'tests/unit/runtime/launcher/channel-probe.test.ts', subject: 'src/runtime/launcher/lifecycle-core.ts' },
  { path: 'tests/unit/runtime/launcher/create-worktree.test.ts', subject: 'src/runtime/launcher/create-worktree.ts' },
  { path: 'tests/unit/runtime/launcher/harness-registry.test.ts', subject: 'src/runtime/launcher/harness-registry.ts' },
  { path: 'tests/unit/runtime/launcher/injection-channel.integration.test.ts', subject: 'src/runtime/launcher/injection-seam.ts' },
  { path: 'tests/unit/runtime/launcher/injection-seam.test.ts', subject: 'src/runtime/launcher/injection-seam.ts' },
  { path: 'tests/unit/runtime/launcher/lifecycle.test.ts', subject: 'src/runtime/launcher/lifecycle-core.ts' },
  { path: 'tests/unit/runtime/launcher/on-ramps.test.ts', subject: 'src/runtime/launcher/harnesses/index.ts' },
  { path: 'tests/unit/runtime/launcher/production-deps.test.ts', subject: 'src/runtime/launcher/production-deps.ts' },
  { path: 'tests/unit/runtime/launcher/signals.test.ts', subject: 'src/runtime/launcher/signals.ts' },
  { path: 'tests/unit/runtime/launcher/single-abstraction.guard.test.ts', subject: 'src/runtime/launcher/harnesses/index.ts' },
  { path: 'tests/unit/runtime/launcher/teardown.test.ts', subject: 'src/runtime/launcher/teardown.ts' },
  { path: 'tests/unit/runtime/launcher/topology.test.ts', subject: 'src/runtime/launcher/topology.ts' },
  { path: 'tests/unit/runtime/launcher/verb.test.ts', subject: 'src/runtime/launcher/verb.ts' },
  { path: 'tests/unit/runtime/launcher/wlm-compose.test.ts', subject: 'src/runtime/launcher/wlm-compose.ts' },
  { path: 'tests/unit/verbs/vcs/add-pr-comment.parity.test.ts', subject: 'src/verbs/vcs/add-pr-comment.ts' },
  { path: 'tests/unit/verbs/vcs/add-pr-comment.test.ts', subject: 'src/verbs/vcs/add-pr-comment.ts' },
  { path: 'tests/unit/verbs/vcs/assess-stack.test.ts', subject: 'src/verbs/vcs/assess-stack.ts' },
  { path: 'tests/integration/shepherd-classifier.integration.test.ts', subject: 'src/verbs/vcs/assess-stack.ts' },
  { path: 'tests/integration/1928-pr-observation.test.ts', subject: 'src/vcs/github-pr-observer.ts' },
  { path: 'tests/unit/verbs/vcs/check-ci.test.ts', subject: 'src/verbs/vcs/check-ci.ts' },
  { path: 'tests/unit/verbs/vcs/check-coderabbit.test.ts', subject: 'src/verbs/vcs/check-coderabbit.ts' },
  { path: 'tests/unit/verbs/vcs/check-pr-comments.test.ts', subject: 'src/verbs/vcs/check-pr-comments.ts' },
  { path: 'tests/unit/verbs/vcs/create-issue.parity.test.ts', subject: 'src/verbs/vcs/create-issue.ts' },
  { path: 'tests/unit/verbs/vcs/create-issue.test.ts', subject: 'src/verbs/vcs/create-issue.ts' },
  { path: 'tests/unit/verbs/vcs/create-pr.parity.test.ts', subject: 'src/verbs/vcs/create-pr.ts' },
  { path: 'tests/unit/verbs/vcs/create-pr.test.ts', subject: 'src/verbs/vcs/create-pr.ts' },
  { path: 'tests/unit/verbs/vcs/get-pr-comments.test.ts', subject: 'src/verbs/vcs/get-pr-comments.ts' },
  { path: 'tests/unit/verbs/vcs/list-prs.test.ts', subject: 'src/verbs/vcs/list-prs.ts' },
  { path: 'tests/unit/verbs/vcs/merge-pr.test.ts', subject: 'src/verbs/vcs/merge-pr.ts' },
  { path: 'tests/unit/verbs/vcs/validate-pr-stack.test.ts', subject: 'src/verbs/vcs/validate-pr-stack.ts' },
  { path: 'tests/unit/vcs/require-github.test.ts', subject: 'src/vcs/require-github.ts' },
  { path: 'tests/unit/verbs/team/setup-worktree.test.ts', subject: 'src/verbs/team/setup-worktree.ts' },
  { path: 'tests/unit/verbs/team/setup-worktree.integration.test.ts', subject: 'src/verbs/team/setup-worktree.ts' },
  { path: 'tests/unit/vcs/worktree-provisioner.test.ts', subject: 'src/vcs/worktree-provisioner.ts' },
  { path: 'tests/unit/verbs/worktree/pure/prune-ladder.test.ts', subject: 'src/verbs/worktree/pure/prune-ladder.ts' },
  { path: 'tests/unit/verbs/worktree/manager.prune.test.ts', subject: 'src/verbs/worktree/pure/prune-ladder.ts' },
  { path: 'tests/unit/adapters/cli/cli-merge-orchestrate.test.ts', subject: 'src/registry/actions/orchestrate/merge.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.api-refire.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.busy.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.integration.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.migration.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.parity-harness.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.parity.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/merge-orchestrate.race.test.ts', subject: 'src/verbs/merge/merge-orchestrate.ts' },
  { path: 'tests/unit/verbs/merge/execute-merge.test.ts', subject: 'src/verbs/merge/execute-merge.ts' },
  { path: 'tests/unit/verbs/merge/execute-merge.deprecation-parity.test.ts', subject: 'src/verbs/merge/execute-merge.ts' },
  { path: 'tests/unit/verbs/merge/execute-merge.migration.test.ts', subject: 'src/verbs/merge/execute-merge.ts' },
  { path: 'tests/core/integration/governance/merge-idempotency.test.ts', subject: 'src/verbs/merge/execute-merge.ts' },
  { path: 'tests/unit/verbs/merge/local-git-merge.test.ts', subject: 'src/verbs/merge/local-git-merge.ts' },
  { path: 'tests/unit/verbs/pure/merge-preflight.test.ts', subject: 'src/verbs/pure/merge-preflight.ts' },
  { path: 'tests/unit/verbs/vcs/git-exec-default.test.ts', subject: 'src/verbs/vcs/git-exec-default.ts' },
  { path: 'tests/unit/verbs/worktree/merge-serializer.test.ts', subject: 'src/verbs/worktree/merge-serializer.ts' },
  { path: 'tests/unit/verbs/worktree/serialize-dryrun.test.ts', subject: 'src/verbs/worktree/merge-serializer.ts' },
  { path: 'tests/unit/verbs/pure/execute-merge.test.ts', subject: 'src/verbs/pure/execute-merge.ts' },
  { path: 'tests/unit/verbs/worktree/git-retry.test.ts', subject: 'src/verbs/worktree/git-retry.ts' },
  { path: 'tests/unit/vcs/provider.test.ts', subject: 'src/vcs/provider.ts' },
  { path: 'tests/unit/vcs/github.test.ts', subject: 'src/vcs/github.ts' },
  { path: 'tests/unit/vcs/github-pr-id-injection.test.ts', subject: 'src/vcs/github.ts' },
  { path: 'tests/unit/vcs/gitlab.test.ts', subject: 'src/vcs/gitlab.ts' },
  { path: 'tests/unit/vcs/azure-devops.test.ts', subject: 'src/vcs/azure-devops.ts' },
  { path: 'tests/unit/vcs/factory.test.ts', subject: 'src/vcs/factory.ts' },
  { path: 'tests/unit/vcs/detector.test.ts', subject: 'src/vcs/detector.ts' },
  { path: 'tests/unit/vcs/mutation-owner.test.ts', subject: 'src/vcs/mutation-owner.ts' },
  { path: 'tests/unit/review/registry.test.ts', subject: 'src/review/registry.ts' },
  { path: 'tests/unit/review/providers/coderabbit.test.ts', subject: 'src/review/providers/coderabbit.ts' },
  { path: 'tests/unit/review/providers/github-copilot.test.ts', subject: 'src/review/providers/github-copilot.ts' },
  { path: 'tests/unit/review/providers/human.test.ts', subject: 'src/review/providers/human.ts' },
  { path: 'tests/unit/review/providers/sentry.test.ts', subject: 'src/review/providers/sentry.ts' },
  { path: 'tests/unit/review/providers/unknown.test.ts', subject: 'src/review/providers/unknown.ts' },
  { path: 'tests/unit/verbs/worktree/manager.adopt.test.ts', subject: 'src/verbs/worktree/manager.ts' },
  { path: 'tests/unit/verbs/worktree/manager.reconcile.test.ts', subject: 'src/verbs/worktree/manager.ts' },
  { path: 'tests/unit/verbs/worktree/recovery.test.ts', subject: 'src/verbs/worktree/merge-lease-reconciler.ts' },
  { path: 'tests/unit/verbs/worktree/pure/ownership.test.ts', subject: 'src/verbs/worktree/pure/ownership.ts' },
  { path: 'tests/unit/verbs/worktree/pure/probe.test.ts', subject: 'src/verbs/worktree/pure/probe.ts' },
  { path: 'tests/unit/verbs/worktree/pure/process-identity.test.ts', subject: 'src/verbs/worktree/pure/process-identity.ts' },
  { path: 'tests/unit/runtime/launcher/launch-reconcile.test.ts', subject: 'src/runtime/launcher/launch-reconcile.ts' },
  { path: 'tests/unit/runtime/launcher/liveness.test.ts', subject: 'src/runtime/launcher/liveness.ts' },
  { path: 'tests/acceptance/action-contract-vcs-replay.test.ts', subject: 'src/registry/actions/orchestrate/worktree.ts' },
  { path: 'tests/unit/workflow/state-retry.test.ts', subject: 'src/workflow/state-retry.ts' },
  { path: 'tests/unit/projections/merge-orchestrator/index.test.ts', subject: 'src/projections/merge-orchestrator/index.ts' },
  { path: 'tests/unit/projections/merge-orchestrator/reducer.test.ts', subject: 'src/projections/merge-orchestrator/reducer.ts' },
  { path: 'tests/process/saga-merge-detour.test.ts', subject: 'src/projections/merge-orchestrator/index.ts' },
  { path: 'tests/unit/install/operations/version-check.test.ts', subject: 'src/install/operations/version-check.ts' },
  { path: 'tests/unit/verbs/vcs/push-with-lease.test.ts', subject: 'src/verbs/vcs/push-with-lease.ts' },
  { path: 'tests/unit/skills/prune.test.ts', subject: 'content/remediation/skills/prune/SKILL.md' },
  { path: 'tests/unit/install/commands-checkpoint-validation.test.ts', subject: 'content/continuity/skills/checkpoint/SKILL.md' },
  { path: 'tests/unit/install/skill-content.test.ts', subject: 'content/continuity/skills/checkpoint/SKILL.md' },
  { path: 'tests/unit/review/classifier.test.ts', subject: 'src/review/classifier.ts' },
  { path: 'tests/unit/verbs/gates/check-convergence.test.ts', subject: 'src/verbs/gates/check-convergence.ts' },
  { path: 'tests/unit/verbs/gates/check-coverage-thresholds.test.ts', subject: 'src/verbs/gates/check-coverage-thresholds.ts' },
  { path: 'tests/unit/verbs/gates/check-exploration-depth.test.ts', subject: 'src/verbs/gates/check-exploration-depth.ts' },
  { path: 'tests/unit/verbs/gates/check-invariant-conformance.parity.test.ts', subject: 'src/registry/actions/orchestrate/gates.ts' },
  { path: 'tests/unit/verbs/gates/check-polish-scope.test.ts', subject: 'src/verbs/gates/check-polish-scope.ts' },
  { path: 'tests/unit/verbs/gates/context-economy.test.ts', subject: 'src/verbs/gates/context-economy.ts' },
  { path: 'tests/unit/verbs/gates/contract-drift.parity.test.ts', subject: 'src/registry/actions/orchestrate/gates.ts' },
  { path: 'tests/unit/verbs/gates/design-completeness.test.ts', subject: 'src/verbs/gates/design-completeness.ts' },
  { path: 'tests/unit/verbs/gates/generate-traceability.test.ts', subject: 'src/verbs/gates/generate-traceability.ts' },
  { path: 'tests/unit/verbs/gates/mock-boundary.parity.test.ts', subject: 'src/registry/actions/orchestrate/gates.ts' },
  { path: 'tests/unit/verbs/gates/needs-schema-sync.test.ts', subject: 'src/verbs/gates/needs-schema-sync.ts' },
  { path: 'tests/unit/verbs/gates/operational-resilience.test.ts', subject: 'src/verbs/gates/operational-resilience.ts' },
  { path: 'tests/unit/verbs/gates/plan-coverage.parity.test.ts', subject: 'src/verbs/gates/plan-coverage.ts' },
  { path: 'tests/unit/verbs/gates/plan-coverage.test.ts', subject: 'src/verbs/gates/plan-coverage.ts' },
  { path: 'tests/unit/verbs/gates/post-merge.test.ts', subject: 'src/verbs/gates/post-merge.ts' },
  { path: 'tests/unit/verbs/gates/pre-synthesis-check.test.ts', subject: 'src/verbs/gates/pre-synthesis-check.ts' },
  { path: 'tests/unit/verbs/gates/provenance-chain.test.ts', subject: 'src/verbs/gates/provenance-chain.ts' },
  { path: 'tests/unit/verbs/gates/spec-coverage-check.boundary.test.ts', subject: 'src/verbs/gates/spec-coverage-check.ts' },
  { path: 'tests/unit/verbs/gates/spec-coverage-check.test.ts', subject: 'src/verbs/gates/spec-coverage-check.ts' },
  { path: 'tests/unit/verbs/gates/static-analysis.parity.test.ts', subject: 'src/registry/actions/orchestrate/gates.ts' },
  { path: 'tests/unit/verbs/gates/verify-doc-links.test.ts', subject: 'src/verbs/gates/verify-doc-links.ts' },
  { path: 'tests/unit/verbs/gates/verify-worktree-baseline.test.ts', subject: 'src/verbs/gates/verify-worktree-baseline.ts' },
  { path: 'tests/unit/verbs/gates/verify-worktree.test.ts', subject: 'src/verbs/gates/verify-worktree.ts' },
  { path: 'tests/unit/verbs/gates/workflow-determinism.test.ts', subject: 'src/verbs/gates/workflow-determinism.ts' },
  { path: 'tests/unit/verbs/pure/context-economy.parity.test.ts', subject: 'src/verbs/pure/context-economy.ts' },
  { path: 'tests/unit/verbs/pure/context-economy.test.ts', subject: 'src/verbs/pure/context-economy.ts' },
  { path: 'tests/unit/verbs/pure/design-completeness.parity.test.ts', subject: 'src/verbs/pure/design-completeness.ts' },
  { path: 'tests/unit/verbs/pure/design-completeness.test.ts', subject: 'src/verbs/pure/design-completeness.ts' },
  { path: 'tests/unit/verbs/pure/operational-resilience.parity.test.ts', subject: 'src/verbs/pure/operational-resilience.ts' },
  { path: 'tests/unit/verbs/pure/operational-resilience.test.ts', subject: 'src/verbs/pure/operational-resilience.ts' },
  { path: 'tests/unit/verbs/pure/post-merge.parity.test.ts', subject: 'src/verbs/pure/post-merge.ts' },
  { path: 'tests/unit/verbs/pure/post-merge.test.ts', subject: 'src/verbs/pure/post-merge.ts' },
  { path: 'tests/unit/verbs/pure/provenance-chain.parity.test.ts', subject: 'src/verbs/pure/provenance-chain.ts' },
  { path: 'tests/unit/verbs/pure/provenance-chain.test.ts', subject: 'src/verbs/pure/provenance-chain.ts' },
  { path: 'tests/unit/verbs/pure/workflow-determinism.parity.test.ts', subject: 'src/verbs/pure/workflow-determinism.ts' },
  { path: 'tests/unit/verbs/pure/workflow-determinism.test.ts', subject: 'src/verbs/pure/workflow-determinism.ts' },
  { path: 'tests/unit/verbs/review/classify-review-items.test.ts', subject: 'src/verbs/review/classify-review-items.ts' },
  { path: 'tests/unit/verbs/review/debug-review-gate.test.ts', subject: 'src/verbs/review/debug-review-gate.ts' },
  { path: 'tests/unit/verbs/review/review-diff.test.ts', subject: 'src/verbs/review/review-diff.ts' },
  { path: 'tests/unit/verbs/review/verify-review-triage.test.ts', subject: 'src/verbs/review/verify-review-triage.ts' },
  { path: 'tests/unit/verbs/tasks/task-decomposition.fixtures.test.ts', subject: 'src/verbs/tasks/task-decomposition.ts' },
  { path: 'tests/unit/verbs/tasks/task-decomposition.parity.test.ts', subject: 'src/verbs/tasks/task-decomposition.ts' },
  { path: 'tests/unit/verbs/tasks/task-decomposition.test.ts', subject: 'src/verbs/tasks/task-decomposition.ts' },
  { path: 'tests/unit/verbs/team/post-delegation-check.test.ts', subject: 'src/verbs/team/post-delegation-check.ts' },
  { path: 'tests/unit/verbs/team/verify-delegation-saga.test.ts', subject: 'src/verbs/team/verify-delegation-saga.ts' },
  { path: 'tests/unit/verbs/template-roundtrip.test.ts', subject: 'src/verbs/gates/plan-coverage.ts' },
  { path: 'tests/unit/verbs/vcs/validate-pr-body.test.ts', subject: 'src/verbs/vcs/validate-pr-body.ts' },
  { path: 'tests/integration/oneshot-workflow.test.ts', subject: 'src/verbs/tasks/finalize-oneshot.ts' },
  { path: 'tests/integration/prune-stale-workflows.test.ts', subject: 'src/verbs/team/prune-stale-workflows.ts' },
  { path: 'tests/unit/projections/telemetry/telemetry-queries.test.ts', subject: 'src/projections/telemetry/telemetry-queries.ts' },
  { path: 'tests/unit/pruner/coordinator.test.ts', subject: 'src/pruner/coordinator.ts' },
  { path: 'tests/unit/pruner/integration.test.ts', subject: 'src/pruner/score.ts' },
  { path: 'tests/unit/pruner/pruner.dr7-removal.test.ts', subject: 'src/pruner/coordinator.ts' },
  { path: 'tests/unit/pruner/score.test.ts', subject: 'src/pruner/score.ts' },
  { path: 'tests/unit/registry.prune-knob-removal.test.ts', subject: 'src/registry/actions/orchestrate/lifecycle-ops.ts' },
  { path: 'tests/unit/review/review-triage.test.ts', subject: 'src/review/dispatch.ts' },
  { path: 'tests/unit/review/tools.test.ts', subject: 'src/review/tools.ts' },
  { path: 'tests/unit/review/types.test.ts', subject: 'src/review/types.ts' },
  { path: 'tests/unit/runbooks/decision-runbooks.test.ts', subject: 'src/runbooks/handler.ts' },
  { path: 'tests/unit/runbooks/handler.test.ts', subject: 'src/runbooks/handler.ts' },
  { path: 'tests/unit/runtime/agents/dispatch-shape.prose-binding.test.ts', subject: 'src/runtime/agents/dispatch-shape.ts' },
  { path: 'tests/unit/runtime/agents/dispatch-shape.test.ts', subject: 'src/runtime/agents/dispatch-shape.ts' },
  { path: 'tests/unit/runtime/agents/handler.test.ts', subject: 'src/runtime/agents/handler.ts' },
  { path: 'tests/unit/verbs/dispatch-shape.kill-fixture.test.ts', subject: 'src/runtime/agents/dispatch-shape.ts' },
  { path: 'tests/unit/verbs/gates/assess-refactor-scope.test.ts', subject: 'src/verbs/gates/assess-refactor-scope.ts' },
  { path: 'tests/unit/verbs/gates/cutover-readiness.test.ts', subject: 'src/verbs/gates/cutover-readiness.ts' },
  { path: 'tests/unit/verbs/invariants/add.test.ts', subject: 'src/verbs/invariants/add.ts' },
  { path: 'tests/unit/verbs/invariants/amend.test.ts', subject: 'src/verbs/invariants/amend.ts' },
  { path: 'tests/unit/verbs/invariants/remit-yml-writer.test.ts', subject: 'src/verbs/invariants/remit-yml-writer.ts' },
  { path: 'tests/unit/verbs/invariants/id-uniqueness.test.ts', subject: 'src/verbs/invariants/catalog-file.ts' },
  { path: 'tests/unit/verbs/invariants/parity.test.ts', subject: 'src/registry/actions/orchestrate/invariants.ts' },
  { path: 'tests/unit/verbs/invariants/reserved-tier-guard.test.ts', subject: 'src/verbs/invariants/reserved-tier-guard.ts' },
  { path: 'tests/unit/verbs/invariants/scaffold.test.ts', subject: 'src/verbs/invariants/scaffold.ts' },
  { path: 'tests/unit/verbs/parity.test.ts', subject: 'src/registry/actions/orchestrate/coordination.ts' },
  { path: 'tests/unit/verbs/reconcile-state.test.ts', subject: 'src/verbs/reconcile-state.ts' },
  { path: 'tests/unit/verbs/review/investigation-timer.test.ts', subject: 'src/verbs/review/investigation-timer.ts' },
  { path: 'tests/unit/verbs/review/select-debug-track.test.ts', subject: 'src/verbs/review/select-debug-track.ts' },
  { path: 'tests/unit/verbs/tasks/discover-bridge.test.ts', subject: 'src/verbs/tasks/discover-bridge.ts' },
  { path: 'tests/unit/verbs/tasks/extract-fix-tasks.test.ts', subject: 'src/verbs/tasks/extract-fix-tasks.ts' },
  { path: 'tests/unit/verbs/tasks/extract-intent.test.ts', subject: 'src/verbs/tasks/extract-intent.ts' },
  { path: 'tests/unit/verbs/tasks/extract-task.test.ts', subject: 'src/verbs/tasks/extract-task.ts' },
  { path: 'tests/unit/verbs/tasks/finalize-oneshot.test.ts', subject: 'src/verbs/tasks/finalize-oneshot.ts' },
  { path: 'tests/unit/verbs/tasks/oneshot-state.test.ts', subject: 'src/verbs/tasks/oneshot-state.ts' },
  { path: 'tests/unit/verbs/tasks/parse-task-stamps.test.ts', subject: 'src/verbs/tasks/parse-task-stamps.ts' },
  { path: 'tests/unit/verbs/team/dispatch-guard.test.ts', subject: 'src/verbs/team/dispatch-guard.ts' },
  { path: 'tests/unit/verbs/team/prepare-delegation.integration.test.ts', subject: 'src/verbs/team/prepare-delegation.ts' },
  { path: 'tests/unit/verbs/team/prepare-delegation.stamp.test.ts', subject: 'src/verbs/team/prepare-delegation.ts' },
  { path: 'tests/unit/verbs/team/prepare-delegation.test.ts', subject: 'src/verbs/team/prepare-delegation.ts' },
  { path: 'tests/unit/verbs/team/prepare-review.test.ts', subject: 'src/verbs/team/prepare-review.ts' },
  { path: 'tests/unit/verbs/team/prepare-synthesis.test.ts', subject: 'src/verbs/team/prepare-synthesis.ts' },
  { path: 'tests/unit/verbs/team/prune-safeguards.test.ts', subject: 'src/verbs/team/prune-safeguards.ts' },
  { path: 'tests/unit/verbs/team/prune-stale-workflows.test.ts', subject: 'src/verbs/team/prune-stale-workflows.ts' },
  { path: 'tests/unit/verbs/team/request-synthesize.test.ts', subject: 'src/verbs/team/request-synthesize.ts' },
  { path: 'tests/unit/verbs/team/worktree-baseref.test.ts', subject: 'src/verbs/team/worktree-baseref.ts' },
  { path: 'tests/integration/ideate-update-action.test.ts', subject: 'src/workflow/handlers/update.ts' },
  { path: 'tests/unit/workflow/boundary.test.ts', subject: 'src/workflow/query.ts' },
  { path: 'tests/unit/workflow/cancel-saga-paths.test.ts', subject: 'src/workflow/cancel.ts' },
  { path: 'tests/unit/workflow/cancel.test.ts', subject: 'src/workflow/cancel.ts' },
  { path: 'tests/unit/workflow/event-store-split.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/workflow/idempotency.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/integration.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/reconcile-guard-e2e.test.ts', subject: 'src/workflow/handlers/set.ts' },
  { path: 'tests/unit/events/admission-append-idempotency.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/admission-event-authorization.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/composite.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/cross-stream-handler.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/cross-stream.acceptance.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/cross-stream.bundle.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/subagent-stream-router.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/tools.legacy.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/events/tools.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/verbs/workflow-transition.test.ts', subject: 'src/workflow/handlers/transition.ts' },
  { path: 'tests/unit/workflow/cancel-process-manager.integration.test.ts', subject: 'src/workflow/cancel-process-manager.ts' },
  { path: 'tests/unit/workflow/cancel-process-manager.saga.test.ts', subject: 'src/workflow/cancel-process-manager.ts' },
  { path: 'tests/unit/workflow/cancel-process-manager.test.ts', subject: 'src/workflow/cancel-process-manager.ts' },
  { path: 'tests/unit/workflow/cancel.envelope.test.ts', subject: 'src/workflow/cancel.ts' },
  { path: 'tests/unit/workflow/checkpoint-gate.test.ts', subject: 'src/workflow/handlers/checkpoint.ts' },
  { path: 'tests/unit/workflow/checkpoint.test.ts', subject: 'src/workflow/handlers/checkpoint.ts' },
  { path: 'tests/unit/workflow/cleanup.composite.test.ts', subject: 'src/workflow/cleanup.ts' },
  { path: 'tests/unit/workflow/cleanup.pass-state.test.ts', subject: 'src/workflow/cleanup.ts' },
  { path: 'tests/unit/workflow/cleanup.test.ts', subject: 'src/workflow/cleanup.ts' },
  { path: 'tests/unit/workflow/compensation.legacy.test.ts', subject: 'src/workflow/compensation.ts' },
  { path: 'tests/unit/workflow/compensation.test.ts', subject: 'src/workflow/compensation.ts' },
  { path: 'tests/unit/workflow/composite.next-actions.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/composite.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/event-injection.test.ts', subject: 'src/workflow/handlers/set.ts' },
  { path: 'tests/unit/workflow/handoff-lint.test.ts', subject: 'src/workflow/handoff-lint.ts' },
  { path: 'tests/unit/workflow/hsm-transition-guard.custom-shadow.test.ts', subject: 'src/workflow/hsm-transition-guard.ts' },
  { path: 'tests/unit/workflow/hsm-transition-guard.envelope.test.ts', subject: 'src/workflow/hsm-transition-guard.ts' },
  { path: 'tests/unit/workflow/hsm-transition-guard.shadow.test.ts', subject: 'src/workflow/hsm-transition-guard.ts' },
  { path: 'tests/unit/workflow/hsm-transition-guard.test.ts', subject: 'src/workflow/hsm-transition-guard.ts' },
  { path: 'tests/unit/workflow/parity.test.ts', subject: 'src/workflow/rehydrate.ts' },
  { path: 'tests/unit/workflow/phase-attempt.test.ts', subject: 'src/workflow/handlers/transition.ts' },
  { path: 'tests/unit/workflow/phase-skip-wiring.test.ts', subject: 'src/workflow/handlers/set.ts' },
  { path: 'tests/unit/workflow/query.test.ts', subject: 'src/workflow/query.ts' },
  { path: 'tests/unit/workflow/reconcile-state.test.ts', subject: 'src/workflow/handlers/reconcile.ts' },
  { path: 'tests/unit/workflow/rehydrate.envelope.test.ts', subject: 'src/workflow/rehydrate.ts' },
  { path: 'tests/unit/workflow/rehydrate.test.ts', subject: 'src/workflow/rehydrate.ts' },
  { path: 'tests/unit/workflow/tools.asof.test.ts', subject: 'src/workflow/handlers/get.ts' },
  { path: 'tests/unit/workflow/tools.envelope.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/tools.idempotent-transition.test.ts', subject: 'src/workflow/handlers/transition.ts' },
  { path: 'tests/unit/workflow/tools.init.test.ts', subject: 'src/workflow/handlers/init.ts' },
  { path: 'tests/unit/workflow/tools.legacy.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/tools.playbook.test.ts', subject: 'src/workflow/handlers/get.ts' },
  { path: 'tests/unit/workflow/tools.test.ts', subject: 'src/workflow/tools.ts' },
  { path: 'tests/unit/workflow/tools.update.integration.test.ts', subject: 'src/workflow/handlers/update.ts' },
  { path: 'tests/unit/workflow/tools.update.race.test.ts', subject: 'src/workflow/handlers/update.ts' },
  { path: 'tests/unit/workflow/tools.update.test.ts', subject: 'src/workflow/handlers/update.ts' },
  { path: 'tests/core/integration/governance/denied-transition.test.ts', subject: 'src/workflow/handlers/transition.ts' },
  { path: 'tests/core/process/reserved-event-append.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/helpers/event-replay.test.ts', subject: 'tests/helpers/event-replay.ts' },
  { path: 'tests/process/parity-event-query.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/unit/workflow/decide/finalization.test.ts', subject: 'src/workflow/decide/finalization.ts' },
  { path: 'tests/unit/lifecycle/event-query.test.ts', subject: 'src/lifecycle/event-query.ts' },
  { path: 'tests/process/parity-workflow-rehydrate.test.ts', subject: 'src/workflow/rehydrate.ts' },
  { path: 'tests/unit/workflow/admission/evidence-provenance.test.ts', subject: 'src/workflow/handlers/set.ts' },
  { path: 'tests/unit/adapters/cli/checkpoint-cli-flags.test.ts', subject: 'src/workflow/handlers/checkpoint.ts' },
  { path: 'tests/unit/events/parity.test.ts', subject: 'src/events/tools.ts' },
  { path: 'tests/outcome/telemetry-action-errors.test.ts', subject: 'src/projections/telemetry/tools.ts' },
  { path: 'tests/unit/cli/envelope-parity.test.ts', subject: 'src/projections/telemetry/telemetry-projection.ts' },
  { path: 'tests/unit/projections/quality/attribution.test.ts', subject: 'src/projections/quality/attribution.ts' },
  { path: 'tests/unit/projections/quality/calibrated-correlation.test.ts', subject: 'src/projections/quality/calibrated-correlation.ts' },
  { path: 'tests/unit/projections/quality/flywheel-integration.test.ts', subject: 'src/projections/quality/refinement-signal.ts' },
  { path: 'tests/unit/projections/quality/hints.test.ts', subject: 'src/projections/quality/hints.ts' },
  { path: 'tests/unit/projections/quality/quality-correlation.test.ts', subject: 'src/projections/quality/quality-correlation.ts' },
  { path: 'tests/unit/projections/quality/refinement-signal.test.ts', subject: 'src/projections/quality/refinement-signal.ts' },
  { path: 'tests/unit/projections/quality/regression-detector.test.ts', subject: 'src/projections/quality/regression-detector.ts' },
  { path: 'tests/unit/projections/telemetry/benchmarks/latency.bench.ts', subject: 'src/projections/telemetry/tools.ts' },
  { path: 'tests/unit/projections/telemetry/benchmarks/token-economy.test.ts', subject: 'src/projections/telemetry/tools.ts' },
  { path: 'tests/unit/projections/telemetry/hints.test.ts', subject: 'src/projections/telemetry/hints.ts' },
  { path: 'tests/unit/projections/telemetry/percentile.test.ts', subject: 'src/projections/telemetry/percentile.ts' },
  { path: 'tests/unit/projections/telemetry/quality-hints.test.ts', subject: 'src/projections/telemetry/quality-hints.ts' },
  { path: 'tests/unit/projections/telemetry/telemetry-projection.test.ts', subject: 'src/projections/telemetry/telemetry-projection.ts' },
  { path: 'tests/unit/projections/telemetry/tools.test.ts', subject: 'src/projections/telemetry/tools.ts' },
  { path: 'tests/unit/projections/views/code-quality-view.test.ts', subject: 'src/projections/views/code-quality-view.ts' },
  { path: 'tests/unit/projections/views/composite.output-token-hint.test.ts', subject: 'src/projections/telemetry/tools.ts' },
  { path: 'tests/unit/projections/views/convergence-view.test.ts', subject: 'src/projections/views/convergence-view.ts' },
  { path: 'tests/unit/projections/views/eval-results-view.test.ts', subject: 'src/projections/views/eval-results-view.ts' },
  { path: 'tests/unit/projections/views/gate-reliability-view.production.test.ts', subject: 'src/projections/views/gate-reliability-view.ts' },
  { path: 'tests/unit/projections/views/gate-reliability-view.test.ts', subject: 'src/projections/views/gate-reliability-view.ts' },
  { path: 'tests/unit/projections/views/provenance-view.test.ts', subject: 'src/projections/views/provenance-view.ts' },
  { path: 'tests/unit/projections/views/team-performance-view.test.ts', subject: 'src/projections/views/team-performance-view.ts' },
  { path: 'tests/unit/projections/views/tools.ctx-default.test.ts', subject: 'src/projections/views/handlers/code-quality.ts' },
  { path: 'tests/unit/sync/composite.test.ts', subject: 'src/sync/composite.ts' },
  { path: 'tests/unit/sync/outbox.legacy.test.ts', subject: 'src/sync/outbox.ts' },
  { path: 'tests/unit/sync/outbox.test.ts', subject: 'src/sync/outbox.ts' },
  { path: 'tests/unit/sync/sync-handler.test.ts', subject: 'src/sync/sync-handler.ts' },
  { path: 'tests/unit/projections/session/session-provenance-projection.test.ts', subject: 'src/projections/session/session-provenance-projection.ts' },
  { path: 'tests/unit/cli/cli-follow-expansion.test.ts', subject: 'src/cli/follow-formatter.ts' },
  { path: 'tests/unit/cli/follow-loop.test.ts', subject: 'src/cli/follow-formatter.ts' },
  { path: 'tests/unit/events/liveness-instance-id.emitters.test.ts', subject: 'src/events/liveness-registry.ts' },
  { path: 'tests/unit/events/liveness-registry.test.ts', subject: 'src/events/liveness-registry.ts' },
  { path: 'tests/unit/events/replay-determinism.test.ts', subject: 'src/projections/views/workflow-status-view.ts' },
  { path: 'tests/unit/projections/taskstore/index.test.ts', subject: 'src/projections/taskstore/index.ts' },
  { path: 'tests/unit/projections/taskstore/reducer.test.ts', subject: 'src/projections/taskstore/reducer.ts' },
  { path: 'tests/unit/projections/views/delegation-readiness-view.test.ts', subject: 'src/projections/views/delegation-readiness-view.ts' },
  { path: 'tests/unit/projections/views/delegation-readiness-view.wave-scope.test.ts', subject: 'src/projections/views/delegation-readiness-view.ts' },
  { path: 'tests/unit/projections/views/delegation-timeline-view.test.ts', subject: 'src/projections/views/delegation-timeline-view.ts' },
  { path: 'tests/unit/projections/views/derive-correlation-filters.test.ts', subject: 'src/projections/views/handlers/query.ts' },
  { path: 'tests/unit/projections/views/effective-catalog.test.ts', subject: 'src/projections/views/effective-catalog.ts' },
  { path: 'tests/unit/projections/views/handlers.legacy.test.ts', subject: 'src/projections/views/handlers/pipeline.ts' },
  { path: 'tests/unit/projections/views/lifecycle/errors.test.ts', subject: 'src/projections/views/lifecycle/wait.ts' },
  { path: 'tests/unit/projections/views/lifecycle/operations-fold.bench.ts', subject: 'src/projections/views/lifecycle/operations-fold.ts' },
  { path: 'tests/unit/projections/views/lifecycle/operations-fold.test.ts', subject: 'src/projections/views/lifecycle/operations-fold.ts' },
  { path: 'tests/unit/projections/views/lifecycle/ps.test.ts', subject: 'src/projections/views/lifecycle/ps.ts' },
  { path: 'tests/unit/projections/views/lifecycle/s6-recovery.acceptance.test.ts', subject: 'src/projections/views/lifecycle/ps.ts' },
  { path: 'tests/unit/projections/views/lifecycle/wait.test.ts', subject: 'src/projections/views/lifecycle/wait.ts' },
  { path: 'tests/unit/projections/views/lifecycle/workflow-fold.bench.ts', subject: 'src/projections/views/lifecycle/workflow-fold.ts' },
  { path: 'tests/unit/projections/views/lifecycle/workflow-fold.test.ts', subject: 'src/projections/views/lifecycle/workflow-fold.ts' },
  { path: 'tests/unit/projections/views/materializer.bench.ts', subject: 'src/projections/views/pipeline-view.ts' },
  { path: 'tests/unit/projections/views/pipeline-view.legacy.test.ts', subject: 'src/projections/views/pipeline-view.ts' },
  { path: 'tests/unit/projections/views/pipeline-view.test.ts', subject: 'src/projections/views/pipeline-view.ts' },
  { path: 'tests/unit/projections/views/registry.test.ts', subject: 'src/projections/views/registry.ts' },
  { path: 'tests/unit/projections/views/shepherd-status-view.test.ts', subject: 'src/projections/views/shepherd-status-view.ts' },
  { path: 'tests/unit/projections/views/stack-view.test.ts', subject: 'src/projections/views/stack-view.ts' },
  { path: 'tests/unit/projections/views/synthesis-readiness-view.test.ts', subject: 'src/projections/views/synthesis-readiness-view.ts' },
  { path: 'tests/unit/projections/views/task-detail-view.legacy.test.ts', subject: 'src/projections/views/task-detail-view.ts' },
  { path: 'tests/unit/projections/views/task-detail-view.test.ts', subject: 'src/projections/views/task-detail-view.ts' },
  { path: 'tests/unit/projections/views/tools.asof.test.ts', subject: 'src/projections/views/handlers/workflow-status.ts' },
  { path: 'tests/unit/projections/views/tools.pipeline.test.ts', subject: 'src/projections/views/handlers/pipeline.ts' },
  { path: 'tests/unit/projections/views/tools.test.ts', subject: 'src/projections/views/handlers/delegation-timeline.ts' },
  { path: 'tests/unit/verbs/stack/handlers.test.ts', subject: 'src/verbs/stack/tools.ts' },
  { path: 'tests/unit/verbs/worktree/dispatch.parity.test.ts', subject: 'src/verbs/worktree/handlers.ts' },
  { path: 'tests/unit/verbs/worktree/handlers.test.ts', subject: 'src/verbs/worktree/handlers.ts' },
  { path: 'tests/unit/verbs/worktree/worktree-schemas.test.ts', subject: 'src/verbs/worktree/handlers.ts' },
  { path: 'tests/unit/views/workflow-status-view.test.ts', subject: 'src/projections/views/workflow-status-view.ts' },
  { path: 'tools/conformance/src/parity/lifecycle-verbs.parity.test.ts', subject: 'src/projections/views/lifecycle/ps.ts' },
  { path: 'tests/unit/adapters/cli/cli.correlation-flags.test.ts', subject: 'src/projections/views/handlers/delegation-timeline.ts' },
  { path: 'tests/unit/projections/views/parity.test.ts', subject: 'src/projections/views/handlers/pipeline.ts' },
  { path: 'tests/scripts/check-query-upcast-choke-point.test.ts', subject: 'tools/audit/gates/check-query-upcast-choke-point.mjs' },
  { path: 'tests/unit/adapters/cli/retired-call.test.ts', subject: 'src/adapters/cli/retired-call.ts' },
  { path: 'tests/unit/events/event-migration.test.ts', subject: 'src/events/event-migration.ts' },
  { path: 'tests/unit/events/golden-log-replay.test.ts', subject: 'src/events/event-migration.ts' },
  { path: 'tests/unit/install/operations/migration.test.ts', subject: 'src/install/operations/migration.ts' },
  { path: 'tests/unit/workflow/migration.legacy.test.ts', subject: 'src/workflow/migration.ts' },
  { path: 'tests/unit/workflow/migration.test.ts', subject: 'src/workflow/migration.ts' },
  { path: 'tests/unit/verbs/onboard/hooks.test.ts', subject: 'src/verbs/onboard/hooks.ts' },
  { path: 'tests/unit/verbs/doctor/checks/retired-hooks-present.test.ts', subject: 'src/verbs/doctor/checks/retired-hooks-present.ts' },
  { path: 'tests/acceptance/action-contract-closure.test.ts', subject: 'src/contract/action-contract-closure.ts' },
  { path: 'tests/acceptance/action-contract-compiler.test.ts', subject: 'src/contract/compiler/compile.ts' },
  { path: 'tests/acceptance/action-contract-descriptor.test.ts', subject: 'src/contract/compiler/descriptors.ts' },
  { path: 'tests/acceptance/action-contract-describe.test.ts', subject: 'src/contract/compiler/meta-model.ts' },
  { path: 'tests/acceptance/action-contract-mcp.test.ts', subject: 'src/contract/bindings/generate-registration.ts' },
  { path: 'tests/acceptance/action-contract-cli.test.ts', subject: 'src/contract/cli/cli-surface.ts' },
  { path: 'tests/unit/contract/action-contract-closure.test.ts', subject: 'src/contract/action-contract-closure.ts' },
  { path: 'tests/architecture/action-contract-closure.test.ts', subject: 'src/contract/action-contract-closure.ts' },
  { path: 'tests/architecture/action-contract-closure-kill-fixtures.test.ts', subject: 'src/contract/action-contract-closure.ts' },
  { path: 'tests/architecture/action-contract-reachability-separation.test.ts', subject: 'src/contract/reachability/graph.ts' },
  { path: 'tests/unit/verbs/doctor/action-contract-closure.check.test.ts', subject: 'src/verbs/doctor/checks/action-contract-closure.ts' },
  { path: 'tests/unit/projections/task-store/event-sourced-task-store.test.ts', subject: 'src/projections/task-store/event-sourced-task-store.ts' },
  { path: 'tests/unit/mcp/tasks-methods.test.ts', subject: 'src/mcp/tasks-methods.ts' },
  { path: 'tests/unit/dispatch/tasks-augmented.test.ts', subject: 'src/dispatch/tasks-augmented.ts' },
  { path: 'tests/outcome/tasks-dispatch-lifecycle.test.ts', subject: 'src/dispatch/tasks-augmented.ts' },
  { path: 'tests/unit/events/task-events.test.ts', subject: 'src/projections/task-store/event-sourced-task-store.ts' },
  { path: 'tests/unit/contract/reachability/dispatch-routes.test.ts', subject: 'src/contract/reachability/dispatch-routes.ts' },
  { path: 'tests/unit/contract/reachability/generated.test.ts', subject: 'src/contract/reachability/generate.ts' },
  { path: 'tests/unit/contract/reachability/graph.test.ts', subject: 'src/contract/reachability/graph.ts' },
  { path: 'tests/unit/contract/reachability/kill-fixtures.test.ts', subject: 'src/contract/reachability/collect.ts' },
  { path: 'tests/unit/contract/reachability/collect.test.ts', subject: 'src/contract/reachability/collect.ts' },
  { path: 'tests/unit/contract/sdk/seam.test.ts', subject: 'src/contract/sdk/seam.ts' },
  { path: 'tests/unit/contract/oracle/oracle-seam.test.ts', subject: 'src/contract/oracle/oracle-seam.ts' },
  { path: 'tests/unit/contract/oracle/fixtures.test.ts', subject: 'src/contract/oracle/fixtures.ts' },
  { path: 'tests/unit/contract/ir/builder.test.ts', subject: 'src/contract/ir/builder.ts' },
  { path: 'tests/unit/contract/ir/references.test.ts', subject: 'src/contract/ir/references.ts' },
  { path: 'tests/unit/contract/compiler/descriptors.test.ts', subject: 'src/contract/compiler/descriptors.ts' },
  { path: 'tests/unit/contract/compiler/fixtures.test.ts', subject: 'src/contract/compiler/fixtures.ts' },
  { path: 'tests/unit/contract/compiler/generated.test.ts', subject: 'src/contract/compiler/generate.ts' },
  { path: 'tests/unit/contract/compiler/meta-model.test.ts', subject: 'src/contract/compiler/meta-model.ts' },
  { path: 'tests/unit/contract/compiler/compile.test.ts', subject: 'src/contract/compiler/compile.ts' },
  { path: 'tests/unit/contract/cli/differential-fixtures.test.ts', subject: 'src/contract/cli/differential-fixtures.ts' },
  { path: 'tests/unit/contract/cli/cli-contract-seam.test.ts', subject: 'src/contract/cli/cli-contract-seam.ts' },
  { path: 'tests/unit/contract/bindings/binding-table.type-test.ts', subject: 'src/contract/bindings/binding-table.ts' },
  { path: 'tests/unit/contract/bindings/generate-registration.test.ts', subject: 'src/contract/bindings/generate-registration.ts' },
  { path: 'tests/unit/contract/bindings/verify-bindings.test.ts', subject: 'src/contract/bindings/verify-bindings.ts' },
  { path: 'tests/unit/contract/bindings/binding-table.test.ts', subject: 'src/contract/bindings/binding-table.ts' },
  { path: 'tests/unit/contract/bindings/startup-gate.test.ts', subject: 'src/contract/bindings/verify-bindings.ts' },
  { path: 'tests/unit/contract/authority-collector.test.ts', subject: 'src/contract/authority-collector.ts' },
  { path: 'tests/unit/contract/authority-pin.test.ts', subject: 'src/contract/authority-pin.ts' },
  { path: 'tools/conformance/src/parity/__tests__/packaged-proof.test.ts', subject: 'src/contract/compiler/compile.ts' },
  { path: 'tests/integration/emission-verifier-policy.test.ts', subject: 'src/contract/oracle/fixtures.ts' },
  { path: 'tests/helpers/mcp-client.test.ts', subject: 'tests/helpers/mcp-client.ts' },
  { path: 'tests/unit/install/placeholder-lint.test.ts', subject: 'src/install/placeholder-lint.ts' },
  ...RETIRED_STAGE_TESTS,
  ...RETIRED_EVENT_MODULE_TESTS,
  ...RETIRED_IMPORTER_MODULE_TESTS,
];

describe('test inventory', () => {
  it('TestInventory_AtBaseline_RecordsEveryDiscoveredTestId', () => {
    expect(inventory.totals.testFiles).toBe(fileEntries.length);
    expect(inventory.totals.cases).toBeGreaterThan(10000);
    expect(inventory.totals.unparseableFiles).toBe(0);
    expect(inventory.unparseable).toEqual([]);
  });

  it('TestInventory_Discovery_FoundEveryTrackedTestFile', async () => {
    const missing = (await trackedTestFiles()).filter((rel) => inventory.files[rel] === undefined);

    expect(missing, 'tracked test files absent from the inventory').toEqual([]);
  });

  /**
   * A file that is gone with no relocation entry must appear by name, not as a count. The
   * comparison is the baseline against the tracked tree. A `current` set that comes from the
   * baseline keys makes `dropped` empty for every input.
   */
  it('TestInventory_MissingFile_NamesTheMissingSource', async () => {
    const dropped = unaccountedFor(
      Object.keys(inventory.files),
      new Set([...await trackedTestFiles(), ...RETIRED_TEST_FILES.map((entry) => entry.path), ...RETIRED_EVENT_TYPE_TESTS.map((entry) => entry.path), RETIRED_RESERVED_IMPORTER_TEST.path]),
      inventory.relocations,
    );

    expect(dropped, 'baseline test files neither tracked nor relocated').toEqual([]);
  });

  /** The kill probe for the reconciliation. It calls the same `unaccountedFor` as the check. */
  it('TestInventory_SeededDisappearance_IsReportedByName', async () => {
    const current = new Set(await trackedTestFiles());
    const phantom = 'src/__vanished__.test.ts';

    const missing = unaccountedFor(
      [phantom, ...Object.keys(inventory.files).slice(0, 3)],
      current,
      inventory.relocations,
    );

    expect(missing).toContain(phantom);
  });

  /**
   * Two losses must each give the file name: a file that is gone with no relocation, and a
   * relocation that points at a missing destination. A check of ledger membership alone
   * accepts the second loss. The last assertion is the control: a tracked file reconciles
   * clean.
   */
  it('TestInventory_UnexplainedLoss_NamesTheMissingFileAndBlocks', async () => {
    const current = new Set(await trackedTestFiles());
    const real = Object.keys(inventory.files)[0];
    expect(real, 'the baseline is empty — nothing to reconcile').toBeDefined();

    const vanished = 'tests/unit/__never-existed__.test.ts';
    expect(unaccountedFor([vanished], current, inventory.relocations)).toEqual([vanished]);

    const danglingFrom = 'tests/unit/__moved-nowhere__.test.ts';
    expect(
      unaccountedFor([danglingFrom], current, [
        ...inventory.relocations,
        { from: danglingFrom, to: 'tests/unit/__also-not-here__.test.ts' },
      ]),
      'a relocation pointing at a missing destination was treated as accounted for',
    ).toEqual([danglingFrom]);

    expect(unaccountedFor([real!], current, inventory.relocations)).toEqual([]);
  });

  /**
   * Each former root must hold no tracked test file, and each test that started there must
   * reconcile. Neither condition implies the other.
   *
   * The population is the `from` side of the relocation ledger, filtered to test files. The
   * baseline `files` map holds only the paths after the moves, so a filter by a former root
   * gives nothing. The ledger also holds fixtures and other non-test files, which the test
   * discovery cannot see. A root with no ledger entry fails, because an empty population
   * proves nothing.
   */
  it('TestInventory_AfterFullConsolidation_ReconcilesAgainstBaseline', async () => {
    const current = new Set(await trackedTestFiles());
    const tracked = await trackedTestFiles();
    const retired = [
      ...RETIRED_TEST_FILES, ...RETIRED_EVENT_TYPE_TESTS, RETIRED_RESERVED_IMPORTER_TEST,
    ].map((r) => r.path);
    expect(retired.filter((p) => current.has(p)), 'a retired test file is tracked again').toEqual([]);
    expect(
      RETIRED_TEST_FILES.filter((r) => fs.existsSync(path.join(REPO_ROOT, r.subject))).map((r) => r.subject),
      'a retired test file names a tool that still exists',
    ).toEqual([]);
    for (const { path, events } of RETIRED_EVENT_TYPE_TESTS) {
      expect(liveRetiredEventTypes(events), path).toEqual([]);
    }
    expect(acceptsModuleReservations(
      fs.readFileSync(path.join(REPO_ROOT, RETIRED_RESERVED_IMPORTER_TEST.subject), 'utf8'),
    ), RETIRED_RESERVED_IMPORTER_TEST.path).toBe(false);
    const accounted = new Set([...current, ...retired]);

    for (const { prefix, task } of FORMER_TEST_ROOTS) {
      const left = tracked.filter((f) => f.startsWith(prefix));
      expect(left, `test files remain under ${prefix} (task ${task}, DR-5)`).toEqual([]);

      const fromHere = inventory.relocations
        .filter((r) => r.from.startsWith(prefix) && IS_TEST_FILE.test(r.from))
        .map((r) => r.from);
      expect(
        fromHere.length,
        `the ledger records no relocation out of ${prefix} — this root is unwatched, not clean`,
      ).toBeGreaterThan(0);

      expect(
        unaccountedFor(fromHere, accounted, inventory.relocations),
        `tests lost from ${prefix} (task ${task})`,
      ).toEqual([]);
    }
  });

  /**
   * A test file can stay and still lose cases: a renamed case has a new id, which the
   * identity cannot tell from a deletion. `test-inventory-reconciliation.json` records each
   * rename pair from the one-time audit. Each `from` id must stay absent, and each `to` id
   * must exist.
   */
  it('TestInventory_RenamedCases_StillReconcileAgainstTheTask002Oracle', () => {
    const current = new Set(
      fileEntries.flatMap((e) => e.cases.map((c) => `${c.suite}::${c.name}`)),
    );

    expect(reconciliation.renames.length, 'the reconciliation ledger is empty').toBeGreaterThan(0);

    const resurrected = reconciliation.renames.filter((r) => current.has(r.from));
    expect(resurrected.map((r) => r.from), 'a retired case id is live again — re-audit').toEqual([]);

    const missingDestinations = reconciliation.renames.filter((r) => !current.has(r.to));
    expect(
      missingDestinations.map((r) => `${r.from}  ->  ${r.to}`),
      'a rename destination no longer exists — the case was lost after all',
    ).toEqual([]);
  });

  /**
   * Each test move appends to the relocation map. The test pins the shape of an entry: a
   * source and a different destination.
   */
  it('TestInventory_RelocatedFile_ReconcilesViaTheRelocationMap', () => {
    expect(Array.isArray(inventory.relocations)).toBe(true);

    for (const entry of inventory.relocations) {
      expect(entry.from, 'relocation without a source').toBeTruthy();
      expect(entry.to, 'relocation without a destination').toBeTruthy();
      expect(entry.from).not.toBe(entry.to);
    }
  });

  /**
   * A file move must not change an id that the file contributes. The test computes each id
   * with the local `idOf` helper.
   */
  it('TestInventory_Identity_IsIndependentOfFilePath', () => {
    const sample = fileEntries.find((e) => e.cases.length > 2);
    expect(sample).toBeDefined();

    const before = sample!.cases.map((c) => idOf(sample!, c));
    const moved: FileEntry = { ...sample!, file: `tests/relocated/${path.basename(sample!.file)}` };
    const after = moved.cases.map((c) => idOf(moved, c));

    expect(after).toEqual(before);
  });

  /**
   * A table-driven case is one call site and N executions, so the parsed total is less than
   * the combined count of the runners. The baseline must state this, or the gap reads as
   * missing tests.
   */
  it('TestInventory_CountingSemantics_AreStatedNotAssumed', () => {
    expect(inventory.countingSemantics).toMatch(/call site/i);
    expect(inventory.countingSemantics).toMatch(/each/i);
  });

  /** vitest cannot see a shell suite, so an inventory that comes from the runner drops each one. */
  it('TestInventory_ShellSuites_AreRecordedAtFileGranularity', () => {
    const shell = fileEntries.filter((e) => e.runner === 'shell');

    expect(shell.length).toBe(inventory.totals.shellFiles);
    expect(shell.length).toBeGreaterThan(0);
    for (const entry of shell) expect(entry.cases).toEqual([]);
  });

  /**
   * A computed title has no stable text, and an invented title gives an id that reconciles
   * against nothing. The inventory marks such a case as dynamic. The name check reads the
   * first 20 dynamic cases.
   */
  it('TestInventory_DynamicTitles_AreMarkedRatherThanGuessed', () => {
    const dynamic = fileEntries.flatMap((e) => e.cases.filter((c) => c.dynamic));

    expect(dynamic.length).toBe(inventory.totals.dynamicTitles);
    for (const c of dynamic.slice(0, 20)) expect(c.name).toMatch(/^<dynamic-/);
  });

  /**
   * vitest cannot see a shell suite, and the shell runner cannot see a vitest suite. The two
   * runners are the whole population, because no nested vitest workspace exists.
   */
  it('TestInventory_BothRunners_AreRepresented', () => {
    const runners = new Set(fileEntries.map((e) => e.runner));

    expect(runners).toContain('vitest:root');
    expect(runners).toContain('shell');
    expect(runners).not.toContain('vitest:nested');
  });

  /**
   * Tests are in more than one top-level root. A discovery that reads one root drops the
   * others and still reports a clean total.
   *
   * `src/` and `scripts/` must hold no test. The test asserts their absence, because a root
   * that is only absent from the list has no guard. `test/`, `benchmarks/` and `evals/` must
   * not exist as directories. `docs/` exists and must hold no test.
   */
  it('TestInventory_EveryTestBearingRoot_IsRepresented', () => {
    const roots = new Set(fileEntries.map((e) => e.file.split('/')[0]));

    for (const root of ['tests', 'tools']) {
      expect(roots, `no test file inventoried under ${root}/`).toContain(root);
    }
    expect(roots, 'a test file has re-appeared under src/ (DR-5)').not.toContain('src');
    expect(roots, 'a test file has re-appeared under scripts/ (DR-5)').not.toContain('scripts');
    for (const gone of ['test', 'benchmarks', 'evals']) {
      expect(roots, `the ${gone}/ root has come back (DR-5)`).not.toContain(gone);
      expect(
        fs.existsSync(path.join(REPO_ROOT, gone)),
        `the ${gone}/ directory has come back`,
      ).toBe(false);
    }
    const underDocs = fileEntries.map((e) => e.file).filter((f) => f.startsWith('docs/'));
    expect(underDocs, 'a test appeared under docs/, which holds no tests').toEqual([]);
  });
});
