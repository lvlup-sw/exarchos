/**
 * check_invariant_conformance: an `exarchos_orchestrate` action that checks
 * invariant conformance at review.
 *
 * The gate resolves the effective catalog with `resolveEffectiveCatalog`, the
 * same pipeline as the `invariants_effective` view. So it honors the user
 * catalogs and overrides in `.exarchos.yml`. It evaluates each check-mode
 * invariant tree against the diff. It renders each audit-mode invariant into
 * `auditPrompt` and lists the ids in `auditInvariantIds`. The reviewer answers
 * each id in the `dimensionResults` of the critic claim that `settle` judges.
 *
 * A config that does not load and a registered catalog that does not resolve
 * each give a HIGH finding, so the verdict is not APPROVED. With no `repoRoot`,
 * the config and the catalog take one root: the checkout of the latest prepared
 * capsule of the workflow, else the process directory.
 */

import { createHash } from 'node:crypto';
import path from 'node:path';

import type { ToolResult } from '../../format.js';
import type { EventStore } from '../../events/store.js';
import type { PluginFinding } from '../../review/check-catalog.js';
import type { ExarchosConfig } from '../../config/exarchos-config-schema.js';
import { loadExarchosConfigOutcome } from '../../config/load-exarchos-config.js';
import type { InvariantEntry } from '../../architecture/invariants-loader.js';
import { projectCatalog } from '../../architecture/project-catalog.js';
import {
  resolveEffectiveCatalog,
  type ResolveEffectiveCatalogContext,
  type ResolveEffectiveCatalogResult,
} from '../../architecture/resolve-effective-catalog.js';
import { evaluateTree } from '../../architecture/check-evaluator.js';
import { MatchBudget, MatchBudgetExceededError } from '../../architecture/check-pattern.js';
import {
  projectAuditPrompt,
  EmptyAuditProjectionError,
  type AuditProjection,
} from '../../architecture/audit-prompt.js';
import { AUDIT_DELIVERY_OBLIGATIONS } from '../../architecture/audit-delivery-closure.data.js';
import {
  computeVerdict,
  generateVerdictReport,
} from '../review/review-verdict.js';
import { createEvidenceSubject } from '../../workflow/admission/evidence-subject.js';
import {
  capsuleOfRecord,
  latestPreparedRecordOf,
  WORKFLOW_PREPARED_TYPE,
} from '../prepare/prepared-record.js';
import { runPhaseGateWithEvidence } from './gate-runner.js';
import { requireGateEvent, sameOperationGateKey } from './gate-utils.js';

/**
 * Test seam that supplies the invariant catalog with no disk IO. If a caller
 * injects it, the handler takes the legacy load-and-project path and does not
 * call `resolveEffectiveCatalog`.
 */
export type LoadInvariantsFn = () => InvariantEntry[];

/** Seam for the effective-catalog resolver. The default is the real `resolveEffectiveCatalog`. */
export type ResolveEffectiveCatalogFn = (
  ctx: ResolveEffectiveCatalogContext,
) => ResolveEffectiveCatalogResult;

export interface CheckInvariantConformanceArgs {
  readonly featureId: string;
  /** Workflow kind (default `'feature'`). Drives projection + severity. */
  readonly workflowType?: string;
  /** SDLC phase the gate runs in (default `'review'`). */
  readonly phase?: string;
  /** Files the current change touches (delegate-phase projection input). */
  readonly touchedFiles?: readonly string[];
  /** Unified diff to evaluate check-mode trees against. */
  readonly diff?: string;
  /** Alias for `diff` (mirrors other gate handlers' naming). */
  readonly diffContent?: string;
  /**
   * The directory of the config and the catalog when no loader is injected.
   * Without it, the root is the checkout of the latest prepared capsule of the workflow, else the process directory.
   */
  readonly repoRoot?: string;
  /** Explicit config. Tests use it so that they do not read `.exarchos.yml`. */
  readonly config?: ExarchosConfig;
  /**
   * Legacy test seam that supplies the catalog. If set, the handler takes the
   * legacy load-and-project path and does not call `resolveEffectiveCatalog`.
   */
  readonly loadInvariantsFn?: LoadInvariantsFn;
  /**
   * Legacy test seam for the user-catalog layer. The handler reads it only on
   * the legacy path, and a throw gives a HIGH finding. On the production path,
   * the user layer comes from `config.invariants.catalogs`, and a malformed
   * user catalog shows in the resolver `unresolvedSources`.
   */
  readonly loadUserInvariantsFn?: LoadInvariantsFn;
  /**
   * Seam for the effective-catalog resolver on the production path. The
   * default is `resolveEffectiveCatalog`.
   */
  readonly resolveEffectiveCatalogFn?: ResolveEffectiveCatalogFn;
}

/**
 * The success payload of the gate. It must stay in step with
 * `CheckInvariantConformanceData` in `check-invariant-conformance-schema.ts`,
 * which the registry advertises and the MCP adapter validates.
 */
interface CheckInvariantConformanceResult {
  readonly verdict: 'APPROVED' | 'NEEDS_FIXES' | 'BLOCKED';
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly findings: readonly PluginFinding[];
  /** Audit-mode prompt block for the review subagent. It can be empty. */
  readonly auditPrompt: string;
  /**
   * The invariant ids in {@link auditPrompt}, sorted by id. The review skill
   * tells the reviewer to judge each id and to answer it in the
   * `dimensionResults` of the critic claim that `settle` judges.
   */
  readonly auditInvariantIds: readonly string[];
  /**
   * Why {@link auditPrompt} holds what it holds. `no-audit-entries` means that
   * no audit-mode invariant applied. `no-subject` means that the projection
   * resolved nothing, which is a lost subject and not a clean audit.
   */
  readonly auditProjection: 'rendered' | 'no-audit-entries' | 'no-subject';
  /** Size of the projected catalog slice — the audit's denominator. */
  readonly applicableCount: number;
  readonly report: string;
}

/**
 * Resolve an invariant's effective severity for the gate context. Precedence:
 * `by-phase` > `by-workflow` > `default`. An entry with no `severity` block
 * defaults to `advisory`.
 */
function resolveSeverity(
  entry: InvariantEntry,
  workflowType: string,
  phase: string,
): 'blocking' | 'advisory' {
  const sev = entry.severity;
  if (sev === undefined) return 'advisory';
  const byPhase = sev['by-phase']?.[phase];
  if (byPhase !== undefined) return byPhase;
  const byWorkflow = sev['by-workflow']?.[workflowType];
  if (byWorkflow !== undefined) return byWorkflow;
  return sev.default;
}

/** Map context-resolved invariant severity to a PluginFinding severity. */
function toFindingSeverity(severity: 'blocking' | 'advisory'): PluginFinding['severity'] {
  return severity === 'blocking' ? 'HIGH' : 'MEDIUM';
}

/**
 * Runs the gate through `runPhaseGateWithEvidence`. The runner records the
 * durable gate evidence before a success result returns, as the other review
 * gates do.
 */
export async function handleCheckInvariantConformance(
  args: CheckInvariantConformanceArgs,
  stateDir: string,
  eventStore: EventStore,
): Promise<ToolResult> {
  if (!eventStore) {
    return {
      success: false,
      error: {
        code: 'MISWIRED_CONTEXT',
        message: 'handleCheckInvariantConformance: eventStore is required',
      },
    };
  }

  if (!args.featureId) {
    return {
      success: false,
      error: { code: 'INVALID_INPUT', message: 'featureId is required' },
    };
  }

  const featureId = args.featureId;
  const diffDigest = createHash('sha256')
    .update(args.diff ?? args.diffContent ?? '', 'utf8')
    .digest('hex');
  return runPhaseGateWithEvidence({
    streamId: featureId,
    gateClass: 'invariant-conformance',
    requirementId: 'requirement:invariant-conformance',
    stateDir,
    eventStore,
    subject: (phaseAttemptId) =>
      createEvidenceSubject(
        { kind: 'phase-attempt', phaseAttemptId },
        {
          gate: 'invariant-conformance',
          workflowType: args.workflowType ?? null,
          phase: args.phase ?? null,
          diffDigest,
        },
      ),
    providerInput: args,
    executeProvider: async () => executeCheckInvariantConformance(args, eventStore),
  });
}

/**
 * The root of the config and the catalog for a run with no `repoRoot`: the checkout of the latest prepared capsule of the workflow.
 * A workflow with no prepared record and a capsule with no scope give the process directory.
 * A capsule that custody cannot return makes the read throw. The gate catches the throw and takes the process directory too.
 */
async function reviewRootOf(featureId: string, eventStore: EventStore): Promise<string> {
  const latest = latestPreparedRecordOf(await eventStore.query(featureId, { type: WORKFLOW_PREPARED_TYPE }));
  if (latest === undefined) return process.cwd();
  let checkout: string | undefined;
  try {
    checkout = (await capsuleOfRecord(latest.record, eventStore.bundleStore))?.capsule.settlementContract.scope?.checkout;
  } catch {
    return process.cwd();
  }
  return checkout ?? process.cwd();
}

/** The config of one run on the production path, the root of its relative catalogs, and the finding of a config that does not load. */
interface ReviewConfig {
  readonly config: ExarchosConfig | undefined;
  readonly catalogRoot: string;
  readonly finding?: PluginFinding;
}

/**
 * Loads the config of one run on the production path, because the action schema carries no `config`.
 * A call with a `repoRoot` loads from it, and its relative catalogs resolve against it.
 * Else the root comes from {@link reviewRootOf}. A relative catalog then resolves against the directory of the loaded config file, else against the root.
 * A config that does not load gives a HIGH finding, and the run continues with no config.
 */
async function reviewConfigOf(args: CheckInvariantConformanceArgs, eventStore: EventStore): Promise<ReviewConfig> {
  const root = args.repoRoot ?? (await reviewRootOf(args.featureId, eventStore));
  if (args.config !== undefined) return { config: args.config, catalogRoot: root };
  const outcome = loadExarchosConfigOutcome(root);
  if (outcome.kind === 'loaded') {
    const catalogRoot = args.repoRoot ?? path.dirname(outcome.result.source);
    return { config: outcome.result.config, catalogRoot };
  }
  if (outcome.kind === 'absent') return { config: undefined, catalogRoot: root };
  return {
    config: undefined,
    catalogRoot: root,
    finding: {
      source: 'exarchos-config-load',
      severity: 'HIGH',
      message:
        `.exarchos.yml failed to load, so the invariant gate cannot apply the catalogs and the overrides that it ` +
        `registers. The gate ran with default (no-config) settings. Reason: ${outcome.message}`,
    },
  };
}

/**
 * The findings of each check-mode tree of the applicable entries against one diff. All trees share one match budget.
 * A tree that the budget stops counts as violated, at the severity of its invariant. A tree that throws gives a LOW finding.
 */
function evaluateCheckEntries(applicable: readonly InvariantEntry[], diff: string, workflowType: string, phase: string): PluginFinding[] {
  const out: PluginFinding[] = [];
  const matchBudget = new MatchBudget();
  for (const entry of applicable) {
    if (entry.enforcement?.mode !== 'check') continue;

    let treeFindings: PluginFinding[];
    try {
      treeFindings = evaluateTree(entry.enforcement.check, diff, phase, matchBudget);
    } catch (err) {
      if (err instanceof MatchBudgetExceededError) {
        out.push({
          source: `invariant:${entry.id}`,
          severity: toFindingSeverity(resolveSeverity(entry, workflowType, phase)),
          dimension: entry.id,
          message:
            `Invariant '${entry.id}' check did not finish inside the match budget, so it counts ` +
            `as violated. Reason: ${err.message}`,
        });
        continue;
      }
      const reason = err instanceof Error ? err.message : String(err);
      out.push({
        source: `invariant:${entry.id}`,
        severity: 'LOW',
        dimension: entry.id,
        message:
          `Invariant '${entry.id}' check evaluation threw and was skipped; ` +
          `treated as non-blocking. Reason: ${reason}`,
      });
      continue;
    }

    if (treeFindings.length === 0) continue;
    const findingSeverity = toFindingSeverity(
      resolveSeverity(entry, workflowType, phase),
    );
    for (const f of treeFindings) {
      out.push({
        ...f,
        source: `invariant:${entry.id}`,
        severity: findingSeverity,
        dimension: entry.id,
      });
    }
  }
  return out;
}

/** The counts and the verdict of the invariant leaf of the critic segment. */
export interface DiffConformance {
  readonly verdict: 'APPROVED' | 'NEEDS_FIXES' | 'BLOCKED';
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly findings: readonly PluginFinding[];
}

/**
 * The check-mode conformance of one diff at one checkout, with no gate record. Settle runs it as the invariant leaf of the critic segment.
 * The config and the effective catalog come from the checkout. With `invariantIds`, only those entries are checked.
 *
 * A config that does not load and a catalog source that does not resolve each give a HIGH finding.
 * A pinned id that the effective catalog does not hold also gives a HIGH finding.
 * Advisory enforcement keeps the findings. A missing pinned invariant or unavailable catalog still blocks.
 */
export function conformanceOfDiff(input: {
  readonly repoRoot: string;
  readonly workflowType: string;
  readonly phase: string;
  readonly diff: string;
  readonly invariantIds?: ReadonlySet<string>;
}): DiffConformance {
  const findings: PluginFinding[] = [];
  const outcome = loadExarchosConfigOutcome(input.repoRoot);
  const config = outcome.kind === 'loaded' ? outcome.result.config : undefined;
  if (outcome.kind === 'invalid') {
    findings.push({ source: 'exarchos-config-load', severity: 'HIGH',
      message: '.exarchos.yml failed to load, so the critic segment cannot apply the catalogs that it registers.' });
  }
  const catalogRoot = outcome.kind === 'loaded' ? path.dirname(outcome.result.source) : input.repoRoot;
  const { entries, warnings, unresolvedSources } = resolveEffectiveCatalog({
    repoRoot: catalogRoot, ...(config === undefined ? {} : { config }), phase: input.phase, workflowType: input.workflowType,
  });
  const unresolved = new Set(unresolvedSources.map((source) => source.warning));
  for (const warning of warnings) {
    findings.push({ source: 'effective-catalog', severity: unresolved.has(warning) ? 'HIGH' : 'LOW', message: warning });
  }
  const pinned = input.invariantIds;
  const applicable = pinned === undefined ? entries : entries.filter((entry) => pinned.has(entry.id));
  const effective = new Set(entries.map((entry) => entry.id));
  for (const id of [...(pinned ?? [])].filter((pinnedId) => !effective.has(pinnedId)).sort()) {
    findings.push({ source: `invariant:${id}`, severity: 'HIGH', dimension: id,
      message: `The capsule pins invariant '${id}', and the effective catalog of the checkout does not hold it, so the critic cannot check it.` });
  }
  const unavailable = findings.some((finding) => finding.severity === 'HIGH');
  findings.push(...evaluateCheckEntries(applicable, input.diff, input.workflowType, input.phase));
  const counts = {
    high: findings.filter((finding) => finding.severity === 'HIGH').length,
    medium: findings.filter((finding) => finding.severity === 'MEDIUM').length,
    low: findings.filter((finding) => finding.severity === 'LOW').length,
  };
  const advisory = config?.invariants?.enforcement?.review === 'advisory';
  return { verdict: computeVerdict(advisory && !unavailable ? { high: 0, medium: 0, low: 0 } : counts), ...counts, findings };
}

/**
 * Evaluates the invariants for one gate run.
 *
 * Without `loadInvariantsFn`, it loads the config through {@link reviewConfigOf}.
 * A config that does not load, a registered catalog that does not resolve and a throw of the user-catalog seam each add a `HIGH` finding.
 * All check trees of one run share one match budget. A tree that the budget stops counts as violated, at the severity of its invariant.
 * Another resolver warning, a check tree that throws and an empty catalog slice each add a `LOW` finding. No finding stops the gate.
 *
 * An empty slice gives `auditProjection: 'no-subject'`, so it cannot read as a clean audit. Each check-mode finding takes the severity that its invariant resolves for the context.
 * If `invariants.enforcement.review` is `advisory`, the verdict uses zero counts, but the result keeps the real counts.
 */
async function executeCheckInvariantConformance(
  args: CheckInvariantConformanceArgs,
  eventStore: EventStore,
): Promise<ToolResult> {
  const workflowType = args.workflowType ?? 'feature';
  const phase = args.phase ?? 'review';
  const diff = args.diff ?? args.diffContent ?? '';

  const findings: PluginFinding[] = [];
  let effectiveConfig: ExarchosConfig | undefined = args.config;

  let applicable: InvariantEntry[];
  if (args.loadInvariantsFn) {
    const shipped = args.loadInvariantsFn();
    let userLayer: InvariantEntry[] = [];
    if (args.loadUserInvariantsFn) {
      try {
        userLayer = args.loadUserInvariantsFn();
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        findings.push({
          source: 'user-catalog-load',
          severity: 'HIGH',
          message:
            `User invariant catalog failed to load and was skipped; ` +
            `evaluated shipped layers only. Reason: ${reason}`,
        });
      }
    }
    applicable = projectCatalog([...shipped, ...userLayer], {
      phase,
      workflowType,
      ...(args.touchedFiles ? { touchedFiles: [...args.touchedFiles] } : {}),
    });
  } else {
    const review = await reviewConfigOf(args, eventStore);
    effectiveConfig = review.config;
    if (review.finding !== undefined) findings.push(review.finding);
    const resolve = args.resolveEffectiveCatalogFn ?? resolveEffectiveCatalog;
    const { entries, warnings, unresolvedSources } = resolve({
      repoRoot: review.catalogRoot,
      ...(effectiveConfig !== undefined ? { config: effectiveConfig } : {}),
      phase,
      workflowType,
      ...(args.touchedFiles ? { touchedFiles: [...args.touchedFiles] } : {}),
    });
    applicable = entries;
    const unresolved = new Set(unresolvedSources.map((source) => source.warning));
    for (const warning of warnings) {
      findings.push({
        source: 'effective-catalog',
        severity: unresolved.has(warning) ? 'HIGH' : 'LOW',
        message: warning,
      });
    }
  }

  findings.push(...evaluateCheckEntries(applicable, diff, workflowType, phase));

  let projection: AuditProjection | undefined;
  try {
    projection = projectAuditPrompt(applicable);
  } catch (err) {
    if (!(err instanceof EmptyAuditProjectionError)) throw err;
    findings.push({
      source: 'invariant-audit',
      severity: 'LOW',
      message:
        `No invariant was audited: ${err.message} Reported rather than rendered ` +
        `as an empty prompt.`,
    });
  }

  const auditPrompt = projection?.prompt ?? '';
  const auditInvariantIds = projection?.invariantIds ?? [];
  const auditProjection = projection?.status ?? 'no-subject';

  let high = 0;
  let medium = 0;
  let low = 0;
  for (const finding of findings) {
    switch (finding.severity) {
      case 'HIGH': high++; break;
      case 'MEDIUM': medium++; break;
      case 'LOW': low++; break;
    }
  }

  const counts = { high, medium, low };

  const enforcementReview =
    effectiveConfig?.invariants?.enforcement?.review ?? 'blocking';
  const verdict =
    enforcementReview === 'advisory'
      ? computeVerdict({ high: 0, medium: 0, low: 0 })
      : computeVerdict(counts);
  const report =
    generateVerdictReport(verdict, counts) +
    renderAuditDirective(auditInvariantIds);

  const result: CheckInvariantConformanceResult = {
    verdict,
    high,
    medium,
    low,
    findings,
    auditPrompt,
    auditInvariantIds,
    auditProjection,
    applicableCount: applicable.length,
    report,
  };
  const carrier: ToolResult = { success: true, data: result };

  const unrecorded = await requireGateEvent(
    eventStore,
    args.featureId,
    'invariant-conformance',
    'review',
    verdict === 'APPROVED',
    carrier,
    {
      verdict,
      phase,
      workflowType,
      high,
      medium,
      low,
      applicableCount: applicable.length,
      auditProjection,
      auditInvariantCount: auditInvariantIds.length,
    },
    sameOperationGateKey('invariant-conformance'),
  );
  if (unrecorded !== undefined) return unrecorded;

  return carrier;
}

/** The id of the delivery obligation that governs the audit-mode invariant ids. */
const AUDIT_OBLIGATION_ID = 'invariant-conformance-audit-prompt';

/**
 * Appends the audit-mode obligation to `report`. The text comes from
 * `AUDIT_DELIVERY_OBLIGATIONS`, the same record that `audit-delivery-closure.ts`
 * checks the review skill against, so the directive and the skill step agree.
 * The directive does not replace the skill step. It carries the obligation to
 * a consumer that calls the action without the skill.
 */
function renderAuditDirective(auditInvariantIds: readonly string[]): string {
  if (auditInvariantIds.length === 0) return '';
  const obligation = AUDIT_DELIVERY_OBLIGATIONS.find((o) => o.id === AUDIT_OBLIGATION_ID);
  if (obligation === undefined) return '';
  return (
    `\n\n${auditInvariantIds.length} audit-mode invariant(s) require reviewer ` +
    `judgment and are NOT decided by this gate: ${auditInvariantIds.join(', ')}. ` +
    `Read \`auditPrompt\` for their statements, then ${obligation.expectation}. ` +
    `An unanswered audit-mode invariant is not a pass.`
  );
}
