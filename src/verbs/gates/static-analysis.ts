/**
 * Static analysis gate. It runs the checks of the verification profile through the durable gate producer, which records the gate evidence.
 * A segment reads the profile that the capsule pins. A direct call resolves the profile live at its root.
 * Each check runs in the local approved-check executor, read-only in the checkout. The pure analysis reads the stored leg results.
 */

import { runCommandSync, execFailureFields, outputText } from '../../utils/process.js';
import type { ToolResult } from '../../format.js';
import type { EventStore } from '../../events/store.js';
import { loadExarchosConfigOutcome, type ExarchosConfigOutcome } from '../../config/load-exarchos-config.js';
import { PROFILE_UNRESOLVED, type VerificationProfile } from '../../workflow/verification/profile.js';
import { runDurableGateProducer, type GateSubjectScope } from './durable-gate-producer.js';
import { planBoundaryCheck, type BoundaryLeg } from '../../config/boundary-adapters.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import { verificationJson, type CheckLeg, type CheckPlan } from '../../contract/verification/harness-verification.js';
import {
  commandResultOf, pendingOfDirectCall, refusedCheckResult, runApprovedCheck, type CheckExecutor, type CheckSession,
} from '../verification/check-executor.js';
import {
  profileOf,
  profilePathOf,
  withProfileRoute,
  type GateCarrierVerdict,
  type ProfiledGateArgs,
} from './gate-utils.js';
import { runGatePreflight } from '../pure/gate-preflight.js';
import { runStaticAnalysis, staticAnalysisCommandArgvs } from '../pure/static-analysis.js';
import type {
  AdvisorySkip,
  RunCommandFn,
  CommandResult,
  StaticAnalysisInput,
  StaticAnalysisResult as StaticAnalysisRun,
  StaticAnalysisSkipReason,
} from '../pure/static-analysis.js';

interface StaticAnalysisArgs extends ProfiledGateArgs {
  readonly featureId: string;
  /**
   * Repository root to analyze. The gate uses a literal path as given.
   * The value `'auto'` resolves to the agent worktree of the calling delegation. When absent, the root is `process.cwd()`.
   */
  readonly repoRoot?: string;
  /**
   * Explicit agent worktree path, which `repoRoot: 'auto'` uses first.
   * When it is absent, `'auto'` uses the latest `worktree.created` event for `taskId`.
   */
  readonly worktreePath?: string;
  readonly taskId?: string;
  readonly branch?: string;
  readonly baseBranch?: string;
  readonly skipLint?: boolean;
  readonly skipTypecheck?: boolean;
}

/**
 * The completeness of a static-analysis carrier. A `degraded` carrier names each advisory check that gave no verdict.
 * A `complete` carrier has no such check, so it carries no list.
 */
export type StaticAnalysisCompleteness =
  | { readonly completeness: 'complete'; readonly advisorySkips?: never }
  | { readonly completeness: 'degraded'; readonly advisorySkips: readonly [AdvisorySkip, ...AdvisorySkip[]] };

/**
 * The fields of the static-analysis carrier beside its completeness.
 * `verdict` is the closed gate verdict: `pass`, `fail`, or `indeterminate` for a skip. It has the shape of the adequacy carrier.
 */
interface StaticAnalysisCarrierFields {
  readonly verdict: GateCarrierVerdict;
  readonly passed: boolean;
  readonly passCount: number;
  readonly failCount: number;
  readonly skipCount: number;
  readonly report: string;
  /**
   * True when the gate is inconclusive. One cause is a term that the profile does not resolve.
   * The other cause is a constituent check that a skip flag skipped.
   * `passed: false` without `skipped` is a real failure. Callers must treat a skipped gate as inconclusive, not as a pass.
   */
  readonly skipped?: boolean;
  /** Reason code when `skipped` is true ('profile-unresolved' | 'constituent-skipped' | 'repo-root-missing'). */
  readonly skipReason?: string;
  /**
   * The reason code of a skip again, because the gate runner copies only `discriminant` and `reason` into the `gate.executed` row.
   * `task_complete` reads it to tell an unresolved term from a skipped check.
   */
  readonly discriminant?: StaticAnalysisSkipReason;
  /** The cause of a skip as text. It names each check that did not run, or each term that the profile does not resolve. */
  readonly reason?: string;
  /**
   * True when a check did not run or gave no verdict.
   * With `skipped: true`, a skip flag skipped a constituent check. That is distinct from a `profile-unresolved` skip, and it is never a pass.
   * Without `skipped`, an advisory check gave no verdict. `advisorySkips` names it, and `passed` is the verdict of the other checks.
   *
   * It is the older flag, and its values stay for stored rows and readers. `completeness` covers advisory checks only.
   * Thus a constituent-skipped run with no advisory skip states `degraded: true` and `completeness: 'complete'`.
   * A constituent-skipped run with an advisory skip states `completeness: 'degraded'` and names the advisory skip.
   */
  readonly degraded?: boolean;
}

/**
 * The carrier of the static-analysis gate. It states the closed verdict and the completeness, as the adequacy carrier does.
 * The runner copies the completeness and the advisory skips into the `gate.executed` row, so settle and other readers see them.
 */
export type StaticAnalysisCarrier = StaticAnalysisCarrierFields & StaticAnalysisCompleteness;

/** The output limit of one command. A boundary JSON report of this repository is about 2 MB, more than the default of 1 MiB. */
const MAX_COMMAND_OUTPUT_BYTES = 64 * 1024 * 1024;

/**
 * Adapts `runCommandSync` to the `RunCommandFn` signature of `runStaticAnalysis`. No gate route calls it. The tests of the boundary adapters run real tools through it.
 * A command that exits with an error gives its status and output, not a throw.
 * A process with no exit status, because it did not start or a signal stopped it, gives exit 1.
 * The result also carries the signal, and the error code of the runner as `spawnError`, such as `ENOENT` or `ENOBUFS`.
 *
 * @internal Exported so that a test can run real processes through it.
 */
export const execCommandRunner: RunCommandFn = (
  cmd: string,
  args: readonly string[],
  options?: { cwd?: string },
): CommandResult => {
  try {
    const output = runCommandSync(cmd, args, {
      encoding: 'utf-8',
      cwd: options?.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: MAX_COMMAND_OUTPUT_BYTES,
    });
    return { exitCode: 0, stdout: outputText(output), stderr: '' };
  } catch (err: unknown) {
    const failure = execFailureFields(err);
    return {
      exitCode: typeof failure.status === 'number' ? failure.status : 1,
      stdout: outputText(failure.stdout),
      stderr: outputText(failure.stderr),
      ...(typeof failure.signal === 'string' ? { signal: failure.signal } : {}),
      ...(typeof failure.code === 'string' ? { spawnError: failure.code } : {}),
    };
  }
};

/**
 * The fields of one static-analysis run that select its evidence subject. The base defaults to `main`.
 *
 * The task_complete reader uses it to tell a run of the runbook step from other runs.
 * The static-analysis seed of the tests derives its subject from it.
 */
export function staticAnalysisSubjectScope(
  args: Pick<StaticAnalysisArgs, 'featureId' | 'taskId' | 'branch' | 'baseBranch'>,
  repoRoot: string,
): GateSubjectScope {
  return {
    gateClass: 'static-analysis',
    featureId: args.featureId,
    ...(args.taskId ? { taskId: args.taskId } : {}),
    ...(args.branch ? { branch: args.branch } : {}),
    baseRef: args.baseBranch ?? 'main',
    repoRoot,
  };
}

/** The text of a skip cause. It names each unresolved term, each check that did not run and its cause, or the missing root. */
function skipCauseText(skipReason: StaticAnalysisSkipReason, analysisResult: StaticAnalysisRun): string {
  if (skipReason === PROFILE_UNRESOLVED) {
    return analysisResult.unresolvedReason ?? 'the profile resolved no static-analysis check';
  }
  if (skipReason === 'no-toolchain') return 'no supported static-analysis toolchain in the scanned directory';
  if (skipReason === 'repo-root-missing') return 'the call named a task and no repoRoot, so the run scanned nothing';
  const checks = (analysisResult.skippedChecks ?? []).map(({ name, detail }) =>
    detail === undefined ? `${name} did not run` : `${name} did not run (${detail})`,
  );
  return checks.length === 0 ? 'a check did not run' : checks.join(', ');
}

/** The closed verdict of a run status. A skip gives no proof and no finding, so it is `indeterminate`. */
function verdictOfStatus(status: 'pass' | 'fail' | 'skip'): GateCarrierVerdict {
  switch (status) {
    case 'pass':
      return 'pass';
    case 'fail':
      return 'fail';
    case 'skip':
      return 'indeterminate';
  }
}

/** The completeness of a run. Each advisory check that gave no verdict makes the run `degraded`. */
function completenessOf(advisorySkips: readonly AdvisorySkip[] | undefined): StaticAnalysisCompleteness {
  const [first, ...rest] = advisorySkips ?? [];
  return first === undefined
    ? { completeness: 'complete' }
    : { completeness: 'degraded', advisorySkips: [first, ...rest] };
}

/**
 * Maps one run of `runStaticAnalysis` to the carrier of the gate. An `error` status gives `SCRIPT_ERROR`.
 * A `skip` status gives `passed: false`, `skipped: true` and the verdict `indeterminate`, because a skip is never a pass.
 * A skip also sets `discriminant` and `reason`, which the gate runner copies into the `gate.executed` row.
 * An advisory check with no verdict gives the completeness `degraded` with its cause, which the runner copies too.
 * The handler and the static-analysis seed of the tests both call this function, so the two carriers agree.
 */
export function staticAnalysisCarrier(analysisResult: StaticAnalysisRun): ToolResult {
  if (analysisResult.status === 'error') {
    return {
      success: false,
      error: {
        code: 'SCRIPT_ERROR',
        message: analysisResult.error || 'Static analysis error',
      },
    };
  }

  const skipped = analysisResult.status === 'skip';
  const passed = analysisResult.status === 'pass';
  const skipReason = analysisResult.skipReason ?? PROFILE_UNRESOLVED;
  const { passCount, failCount, skipCount, output } = analysisResult;
  const completeness = completenessOf(analysisResult.advisorySkips);
  const degraded = (skipped && skipReason === 'constituent-skipped') || completeness.completeness === 'degraded';

  const result: StaticAnalysisCarrier = {
    verdict: verdictOfStatus(analysisResult.status),
    passed,
    passCount,
    failCount,
    skipCount,
    report: output,
    ...(skipped
      ? { skipped: true, skipReason, discriminant: skipReason, reason: skipCauseText(skipReason, analysisResult) }
      : {}),
    ...(degraded ? { degraded: true } : {}),
    ...completeness,
  };
  return { success: true, data: result };
}

/** The inputs of `runStaticAnalysis` that give the boundary leg its scope, or the fault that leaves it with none. */
type BoundaryScope = Pick<StaticAnalysisInput, 'firstPartyGlobs' | 'unresolvedFirstParty' | 'projectConfigError'>;

/**
 * The boundary scope of one config read: the `ownership.firstParty` globs of the `.exarchos.yml`.
 * No `.exarchos.yml`, or a file with no globs, gives no globs, and the boundary leg then uses the schema default.
 * A file that does not load or cannot be read gives the failure, and the boundary leg then fails with the file and the error.
 */
function boundaryScopeOf(outcome: ExarchosConfigOutcome): BoundaryScope {
  switch (outcome.kind) {
    case 'absent':
      return {};
    case 'loaded':
      return { firstPartyGlobs: outcome.result.config.ownership?.firstParty };
    case 'invalid':
      return { projectConfigError: { source: outcome.source, message: outcome.message } };
  }
}

/**
 * The boundary scope under a pin. The scope comes from the pinned `firstParty` term, so a worktree cannot change what scans it.
 * The worktree config gives only a load failure. A task that breaks its `.exarchos.yml` fails the boundary leg, as on a direct call, and a loaded file gives nothing.
 */
function pinnedBoundaryScope(firstParty: VerificationProfile['firstParty'], outcome: ExarchosConfigOutcome): BoundaryScope {
  const { projectConfigError } = boundaryScopeOf(outcome);
  return {
    projectConfigError,
    ...(firstParty.state === 'resolved' ? { firstPartyGlobs: firstParty.globs } : { unresolvedFirstParty: firstParty.reason }),
  };
}

/**
 * The run of a task call with no `repoRoot`. It is a skip that scans nothing, because no directory is known to be the
 * worktree of the task. The report names the rerun that records a verdict for the task.
 */
function repoRootMissingRun(taskId: string): StaticAnalysisRun {
  return {
    status: 'skip',
    skipReason: 'repo-root-missing',
    output: [
      '## Static Analysis Report',
      '',
      `**Result: SKIP**. The call named task '${taskId}' and no repoRoot, so the run scanned nothing.`,
      "Settle the claim again under a new batch id, so that the step runs with repoRoot 'auto' and the worktreePath of the task.",
    ].join('\n'),
    passCount: 0,
    failCount: 0,
    skipCount: 0,
  };
}

/** The reviewed typed scope of the checks: each resolved command, then each boundary check, and the first-party globs. */
export function staticAnalysisPlan(profile: VerificationProfile): CheckPlan {
  const commands: CheckLeg[] = profile.staticAnalysis.state === 'resolved'
    ? profile.staticAnalysis.checks.flatMap((check): CheckLeg[] => check.command.state === 'resolved'
      ? [{ name: check.name, kind: 'command', argv: [...check.command.argv] }] : [])
    : [];
  const boundary: CheckLeg[] = profile.boundaryChecks.map(check => ({
    name: check.adapter, kind: check.adapter, argv: [...check.command.argv], config: check.config,
  }));
  return {
    operation: 'static-analysis', legs: [...commands, ...boundary],
    ...(profile.firstParty.state === 'resolved' ? { firstParty: [...profile.firstParty.globs] } : {}),
  };
}

/** A runner that returns the stored result of each command leg once, matched by its exact argv. */
function observedCommands(argvs: readonly (readonly string[])[], results: readonly CommandResult[]): RunCommandFn {
  const used = new Set<number>();
  return (cmd, args) => {
    const argv = verificationJson([cmd, ...args]);
    const index = argvs.findIndex((candidate, position) => !used.has(position) && verificationJson(candidate) === argv);
    const result = results[index];
    if (index < 0 || result === undefined) throw new Error('the executor holds no result for this check');
    used.add(index);
    return result;
  };
}

/**
 * Plan one boundary check in the session root, run its scan as the approved leg with the planned scan roots, and classify the result.
 * A settled plan starts no process. The scan operands are the planned arguments after the flags of the approved leg.
 */
async function boundaryLeg(session: CheckSession, leg: number, check: VerificationProfile['boundaryChecks'][number], scope: BoundaryScope): Promise<BoundaryLeg> {
  const planned = planBoundaryCheck(check, {
    repoRoot: session.root, firstPartyGlobs: scope.firstPartyGlobs, unresolvedScope: scope.unresolvedFirstParty,
    projectConfigError: scope.projectConfigError,
  });
  const flags = check.command.argv.length - 1;
  if (planned.adapter === 'dependency-cruiser') {
    const { plan } = planned;
    if (plan.kind === 'settled') return { name: planned.name, result: plan.result };
    return { name: planned.name, result: plan.classify(commandResultOf(await session.run({ leg, append: plan.args.slice(flags) }))) };
  }
  const { plan } = planned;
  if (plan.kind === 'settled') return { name: planned.name, result: plan.result };
  return { name: planned.name, result: plan.classify(commandResultOf(await session.run({ leg, append: plan.args.slice(flags) }))) };
}

/**
 * Runs the checks and the boundary checks of the profile in the local executor, then interprets the stored results with the pure analysis.
 * A direct call resolves the profile with one read of the worktree config, and that read gives the boundary scope.
 * Under a pin, the pinned term gives the scope, and the read gives only a load failure.
 * A refusal of the executor is a failed carrier, which the producer records with no verdict. A profile with no leg starts no executor.
 */
async function runProfiledAnalysis(
  args: StaticAnalysisArgs, repoRoot: string, eventStore: EventStore, executor: CheckExecutor,
): Promise<ToolResult> {
  const outcome = loadExarchosConfigOutcome(repoRoot);
  const profile = profileOf(args, repoRoot, { loadConfig: () => outcome });
  const scope = args.verificationProfile === undefined ? boundaryScopeOf(outcome) : pinnedBoundaryScope(profile.firstParty, outcome);
  const plan = staticAnalysisPlan(profile);
  const commands = staticAnalysisCommandArgvs(profile.staticAnalysis, args);
  const analyse = (runCommand: RunCommandFn, observedBoundaryLegs?: readonly BoundaryLeg[]) => runStaticAnalysis({
    repoRoot,
    skipLint: args.skipLint,
    skipTypecheck: args.skipTypecheck,
    checks: profile.staticAnalysis,
    boundaryChecks: profile.boundaryChecks,
    profilePath: profilePathOf(args, repoRoot),
    withRoute: (reason) => withProfileRoute(args, reason),
    ...scope,
    runCommand,
    ...(observedBoundaryLegs === undefined ? {} : { observedBoundaryLegs }),
  });
  if (commands.length === 0 && profile.boundaryChecks.length === 0) {
    return staticAnalysisCarrier(analyse(() => { throw new Error('no static-analysis check runs'); }));
  }
  const ran = await executor({
    eventStore, operation: 'static-analysis', streamId: args.featureId, ...(args.taskId === undefined ? {} : { taskId: args.taskId }),
    plan, profileDigest: contentDigest(profile), checkout: repoRoot, coordinate: args.coordinate, workspace: 'checkout',
  }, async (session) => {
    const used = new Set<number>();
    const results: CommandResult[] = [];
    for (const argv of commands) {
      const leg = plan.legs.findIndex((candidate, index) => !used.has(index) && candidate.kind === 'command'
        && verificationJson(candidate.argv) === verificationJson(argv));
      used.add(leg);
      results.push(commandResultOf(await session.run({ leg })));
    }
    const boundary: BoundaryLeg[] = [];
    const first = plan.legs.length - profile.boundaryChecks.length;
    for (const [index, check] of profile.boundaryChecks.entries()) boundary.push(await boundaryLeg(session, first + index, check, scope));
    return analyse(observedCommands(commands, results), boundary);
  });
  return ran.kind === 'refused' ? refusedCheckResult(ran.reason) : staticAnalysisCarrier(ran.value);
}

/**
 * Runs `runGatePreflight` first. It rejects a missing `eventStore` or `featureId`, and resolves a `repoRoot` of `'auto'`.
 * The provider maps the run through `staticAnalysisCarrier`.
 *
 * A call with a `taskId` and no `repoRoot` does not scan the server directory. It records the skip `repo-root-missing`
 * through the producer, and the runner row names no tree. A call with no `taskId` keeps the `process.cwd()` default.
 *
 * @param executor - The local check executor, {@link runApprovedCheck} by default. A test passes its own executor.
 */
export async function handleStaticAnalysis(
  args: StaticAnalysisArgs,
  stateDir: string,
  eventStore: EventStore,
  executor: CheckExecutor = runApprovedCheck,
): Promise<ToolResult> {
  const pre = await runGatePreflight(
    {
      featureId: args.featureId,
      taskId: args.taskId,
      repoRoot: args.repoRoot,
      worktreePath: args.worktreePath,
      handlerName: 'handleStaticAnalysis',
    },
    eventStore,
  );
  if (!pre.ok) return pre.result;
  const missing = args.taskId && !args.repoRoot ? repoRootMissingRun(args.taskId) : undefined;
  const repoRoot = missing === undefined ? pre.repoRoot : '';

  try {
    return await runDurableGateProducer(
      { ...staticAnalysisSubjectScope(args, repoRoot), coordinate: args.coordinate, stateDir, eventStore, unscanned: missing !== undefined },
      async () => missing === undefined ? runProfiledAnalysis(args, repoRoot, eventStore, executor) : staticAnalysisCarrier(missing),
    );
  } catch (error) {
    return pendingOfDirectCall(error, args.coordinate !== undefined);
  }
}
