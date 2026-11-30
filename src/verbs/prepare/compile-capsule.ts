import type { CapsuleInvariantPolicy } from '../../contract/capsule/invariant-policy.js';
/**
 * Compiles one delegation batch into a capsule. The module is pure: the handler reads state, resolves the catalog, and passes in the versions and the timestamp.
 *
 * The stages run in this order:
 * - normalize: the caller pins the registered definition with its `exarchos` extension. Its digest is the `definitionVersion` of the capsule.
 * - bind: the authority of the definition, with the catalog invariants on top.
 * - partition: the outstanding tasks of the plan, already cut into a batch.
 * - lower: the execution profile, which holds the capabilities that the calls of the plane need.
 * - validate: the published contract, then each reference against the pinned definition.
 *
 * A capsule that fails validation is refused, never repaired. The cause is a plan that the batch cannot express, such as a dependency cycle, or a compiler defect.
 */

import { z } from 'zod';
import { preparedDetailDeliverable } from './economy.js';

import { collectConditionRefs, resolveCapsuleReferences } from '../../contract/capsule/capsule-references.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import {
  CRITIC_RESULT_CONTRACT_REF,
  MAX_CRITIC_AUDIT_INVARIANTS,
  ExarchosCapsuleAuthorityV1Schema,
  ExarchosCapsuleV1Schema,
  type CapsuleScope,
  type CapsuleStage,
  type ExarchosCapsuleAuthorityV1,
  type ExarchosCapsuleV1,
} from '../../contract/capsule/exarchos-capsule.js';
import { EdgeConditionNodeSchema } from '../../contract/ir/admission-ir.js';
import { TaskCompletedData, type DesignRevised } from '../../events/schemas.js';
import { findInternalStep } from '../../registry.js';
import { TASK_COMPLETION } from '../../runbooks/definitions.js';
import { VERIFICATION_GATE_NAMES, type RiskTier } from '../../workflow/verification-policy.js';
import type { VerificationProfile } from '../../workflow/verification/profile.js';
import {
  FACT_DECLARATION,
  TASKS_COMPLETE_CONDITION,
} from '../../workflow/admission/built-in-workflow-ir.js';
import { bindCatalogInvariants, type CatalogInvariant } from './bind-authority.js';
import { designVersionId } from './design-version.js';
import type { LoweredDefinition } from './pin-definition.js';
import type { BatchTaskVerification, DelegationBatch } from './partition-tasks.js';
import type { LocatedStage } from './step-locator.js';
import type { PrepareRefusal } from './types.js';
import { compilerPolicy } from '../../contract/capsule/compiler-policy.js';

/**
 * Names the compiler that produced a capsule, so a reader can tell compilations apart.
 * The handler also keys its replay claim on this name, so a capsule of an earlier compiler is not replayed.
 * Raise the number when the compiler changes what it writes into a capsule.
 */
export const PREPARE_COMPILER_VERSION = 'exarchos-prepare-7';

/** The deviation kinds that a worker can propose when an assumption of the capsule does not hold. */
export const DELEGATION_DEVIATION_KINDS: readonly string[] = ['invalidated-assumption', 'missing-context'];

/**
 * The allowed deviation kinds that are material: an accepted deviation of such a kind revises the design.
 * A deviation for missing context does not revise the design, so that kind is absent.
 * The capsule pins this list, so settlement reads the kinds from the capsule that it judges.
 */
const DELEGATION_MATERIAL_DEVIATION_KINDS: readonly string[] = ['invalidated-assumption'];

/** The most accepted design changes that one capsule states. One more statement counts the rest. */
const MAX_BOUND_DESIGN_CHANGES = 8;

/** The most characters that a capsule keeps of a deviation statement, and of a proposed change. */
const DESIGN_CHANGE_TEXT_LIMIT = 280;

/** The most characters that a capsule keeps of the name of a deciding actor. */
const DESIGN_CHANGE_ACTOR_LIMIT = 80;

/** The mark that ends a text that the compiler cut. The mark counts in the limit. */
const CUT_MARK = '...';

/** The id of the provenance source that pins the design revision rows of the stream. */
const DESIGN_REVISIONS_SOURCE_ID = 'design-revisions';

/** The id of the provenance source that pins the bytes of a readable design record. */
const DESIGN_RECORD_SOURCE_ID = 'design-record';

/** The id of the provenance source that pins the reference of a design record that prepare cannot read. */
const DESIGN_REFERENCE_SOURCE_ID = 'design-reference';

/**
 * The gates that the settlement segment runs: each registry gate step of the task-completion runbook.
 * A pattern names only these gates, so the capsule names no gate that settlement never runs.
 */
const SEGMENT_GATES: ReadonlySet<string> = new Set(
  TASK_COMPLETION.steps
    .filter((step) => step.tool === 'exarchos_orchestrate' && step.action.startsWith('check_'))
    .map((step) => step.action),
);

/**
 * One accepted design change, as the settlement bundle of its revision holds it.
 * The handler reads it from custody. The compiler cuts the texts and writes the statement.
 */
export interface AcceptedDesignChange {
  /** The id of the deviation, as the revision row names it. */
  readonly deviationId: string;
  /** The actor of the decision that accepted the deviation. */
  readonly actor: string;
  /** What the worker found, in its words. */
  readonly statement: string;
  /** The tasks that the deviation names as affected. It is absent when the deviation names none. */
  readonly affectedTasks?: readonly string[];
  /** The change that the worker proposed. It is absent when the worker proposed none. */
  readonly proposedChange?: string;
}

/** One change that a capsule states, and the revision row that names it. */
interface BoundDesignChange {
  readonly revision: DesignRevised;
  readonly change: AcceptedDesignChange;
}

/**
 * The answer of one selection. A complete selection holds the changes that the capsule states, in
 * statement order, and the count of the changes that it does not state.
 * An incomplete selection names the next revision whose changes it needs, and one deviation that it lacks.
 */
type DesignChangeSelection =
  | { readonly complete: true; readonly bound: readonly BoundDesignChange[]; readonly leftOut: number }
  | { readonly complete: false; readonly unread: DesignRevised; readonly lacking: string };

/**
 * Selects the accepted changes that a capsule states. `accepted` holds the changes that the caller
 * read from the settlement bundles. A revision is read when `accepted` holds each deviation of its row.
 *
 * The first group holds each change that names a task of the batch, and the second group holds the rest.
 * `settle` writes each row with the tasks that its changes name. Thus only a row that names a task of the batch gives the first group.
 * The order and the reads rest on that property of a row.
 *
 * Each group has the newest revision first. In one revision, the order is that of the deviation ids on its row.
 * The first eight changes in that order are bound.
 *
 * The walk asks for a revision only while one of its changes can be bound.
 * Thus a caller that reads each revision that the selection asks for reads the bundles of the bound revisions only.
 */
export function selectDesignChanges(
  revisions: readonly DesignRevised[],
  batchTaskIds: readonly string[],
  accepted: readonly AcceptedDesignChange[],
): DesignChangeSelection {
  const inBatch = new Set(batchTaskIds);
  const namesBatchTask = (taskIds: readonly string[] = []): boolean =>
    taskIds.some((taskId) => inBatch.has(taskId));
  const given = new Map(accepted.map((change) => [change.deviationId, change]));
  const newestFirst = [...revisions].sort((a, b) => b.nextDesignVersion - a.nextDesignVersion);

  const bound: BoundDesignChange[] = [];
  for (const firstGroup of [true, false]) {
    for (const revision of newestFirst) {
      if (bound.length >= MAX_BOUND_DESIGN_CHANGES) break;
      const rowNamesBatchTask = namesBatchTask(revision.affectedTasks);
      if (firstGroup && !rowNamesBatchTask) continue;
      const changes: AcceptedDesignChange[] = [];
      for (const deviationId of revision.deviationIds) {
        const change = given.get(deviationId);
        if (change === undefined) return { complete: false, unread: revision, lacking: deviationId };
        changes.push(change);
      }
      for (const change of changes) {
        if (bound.length >= MAX_BOUND_DESIGN_CHANGES) break;
        const inFirstGroup = rowNamesBatchTask && namesBatchTask(change.affectedTasks);
        if (inFirstGroup === firstGroup) bound.push({ revision, change });
      }
    }
  }
  const named = revisions.reduce((count, revision) => count + revision.deviationIds.length, 0);
  return { complete: true, bound, leftOut: named - bound.length };
}

/**
 * What a capsule pins about the repository of its batch.
 * `scope` holds the repository, the checkout and the config digest. The settlement contract pins it, so settlement reads the repository from the capsule that it judges.
 * `baseCommit` is the commit of the base in the checkout. Each task holds it beside its base, so settlement can tell a worktree that does not fork from it.
 */
export interface ScopePin {
  readonly scope: CapsuleScope;
  readonly baseCommit: string;
}

export interface CompileCapsuleInput {
  readonly workflowId: string;
  readonly capsuleVersion: number;
  readonly lowered: LoweredDefinition;
  readonly batch: DelegationBatch;
  readonly catalogInvariants: readonly CatalogInvariant[];
  /** The workflow's design artifact reference, when it records one. */
  readonly designRef: string | undefined;
  /**
   * The sha256 of the bytes of the design record, when the reference resolves under the checkout and the record reads.
   * With it, the design source pins the bytes. Without it, the design source pins the reference.
   */
  readonly designRecordDigest?: string;
  /**
   * The design version of the stream: the revision counter that the handler folds from its events.
   * It starts at 1, and each recorded design revision moves it. The capsule identity carries its id.
   */
  readonly designVersion: number;
  /**
   * The design revision rows of the stream, in commit order. The capsule states the changes that
   * {@link selectDesignChanges} binds from them, and its provenance pins all the rows.
   */
  readonly designRevisions: readonly DesignRevised[];
  /**
   * The accepted changes of the bound revisions, which the handler read from their settlement bundles.
   * The compilation is refused when it lacks a change of a revision that the selection asks for.
   */
  readonly acceptedChanges: readonly AcceptedDesignChange[];
  /**
   * The compiler name that the capsule records in its provenance.
   * The handler passes the name that it keys the replay claim on, so the record and the claim agree.
   */
  readonly compilerVersion: string;
  /**
   * The branch that each task in the batch forks from: the integration branch of the workflow,
   * which the handler resolves. It is frozen into the verification terms of each task, so the
   * diff gates measure the task diff from its start.
   */
  readonly baseRef: string;
  /**
   * The full integration ref of the workflow, which the handler resolved from the recorded integration branch.
   * Only compiler 8-vcs and later pin it, as the integration term of the settlement contract. Each other compiler ignores it.
   * A capsule with no task pins no integration term.
   */
  readonly integrationRef?: string;
  /**
   * The scope and the base commit that the handler observed. The handler always passes them, so each capsule that it records pins both.
   * A direct caller that passes none gets a capsule with no scope and no base commit, as an earlier compiler wrote it.
   */
  readonly pin?: ScopePin;
  /**
   * The verification profile of the checkout. The handler always passes it, so each capsule that it records pins the profile.
   * A direct caller that passes none gets a capsule with no profile.
   */
  readonly verificationProfile?: VerificationProfile;
  readonly verificationProfileApproval?: string;
  readonly invariantPolicy?: CapsuleInvariantPolicy;
  readonly invariantPolicyApproval?: string;
  /**
   * The capabilities that a runtime must hold to run this batch through the plane.
   * The handler derives them from the registry. An empty list attaches no profile.
   */
  readonly executionProfile: { readonly capabilities: readonly string[] };
  /**
   * The gates that verify a task at a given tier, with the project overrides applied.
   * The handler resolves them through the policy composer, so the capsule states the sequence that the gate routing uses.
   */
  readonly verificationSequence: (riskTier: RiskTier, boundaryTouching: boolean) => readonly string[];
  /** The gates that the checkout config disables. A pattern names none of them. */
  readonly disabledGates?: readonly string[];
  readonly skipPhases?: readonly string[];
  readonly compiledAt: string;
  /**
   * The stages of the batch step in definition order, from the step locator. Only compiler 9 and compiler 10 write them into the capsule.
   * A staged compilation with no stages gets the task-batch stage alone. A compiler 10 compilation gets the whole stage path of the workflow.
   */
  readonly stages?: readonly LocatedStage[];
  /**
   * The effective catalog at the step of the critic stage. The authority binds these invariants too, and the critic stage pins their ids.
   * The catalog of the batch step does not hold an invariant whose phase affinity names only the critic step.
   */
  readonly criticCatalogInvariants?: readonly CatalogInvariant[];
}

export type CompileOutcome =
  | { readonly ok: true; readonly capsule: ExarchosCapsuleV1 }
  | { readonly ok: false; readonly refusal: PrepareRefusal };

type CapsuleFieldType = 'string' | 'number' | 'boolean' | 'array' | 'object';

function capsuleFieldTypeOf(schema: z.core.$ZodType): CapsuleFieldType | undefined {
  if (schema instanceof z.ZodOptional) return capsuleFieldTypeOf(schema.unwrap());
  if (schema instanceof z.ZodString || schema instanceof z.ZodEnum) return 'string';
  if (schema instanceof z.ZodNumber) return 'number';
  if (schema instanceof z.ZodBoolean) return 'boolean';
  if (schema instanceof z.ZodArray) return 'array';
  if (schema instanceof z.ZodObject) return 'object';
  return undefined;
}

/**
 * The fields of the completion record that a runtime does not return, because settlement derives them.
 * Settlement produces `evidence` and `verified` when it runs the verification of the task. If a runtime returns them, the runtime certifies its own work.
 * A claim names its task outside its fields, so `taskId` is not a result field.
 */
const SETTLEMENT_DERIVED_FIELDS: ReadonlySet<string> = new Set(['taskId', 'evidence', 'verified']);

/**
 * The result shape that each delegated task returns: `worktreePath`, `branch`, then each task-completion schema field that settlement does not derive.
 * `worktreePath` is not on that schema. `task_complete` copies it from the result onto the fact.
 * `worktreePath` is required, because settlement runs the verification of the task against that worktree.
 * `branch` is for the gates that diff against a base.
 * The function throws when a schema field has a type that the flat capsule field vocabulary cannot carry.
 */
function delegatedTaskResultFields(): { name: string; type: CapsuleFieldType; required: boolean }[] {
  const fields: { name: string; type: CapsuleFieldType; required: boolean }[] = [
    { name: 'worktreePath', type: 'string', required: true },
    { name: 'branch', type: 'string', required: false },
  ];
  for (const [name, schema] of Object.entries(TaskCompletedData.shape)) {
    if (SETTLEMENT_DERIVED_FIELDS.has(name)) continue;
    const type = capsuleFieldTypeOf(schema);
    if (type === undefined) {
      throw new Error(
        `the task-completion field '${name}' has a type the capsule's flat field vocabulary cannot carry`,
      );
    }
    fields.push({ name, type, required: !(schema instanceof z.ZodOptional) });
  }
  return fields;
}

/**
 * The evidence kinds that a claim can cite: the gate class of each ladder gate, from its row in the internal step table.
 * The reference beside a cited kind must resolve to a row of that class on the stream. A claim points at evidence and does not carry it.
 */
function delegatedEvidenceKinds(): string[] {
  return VERIFICATION_GATE_NAMES.map((name) => {
    const gateClass = findInternalStep('exarchos_orchestrate', name)?.gate?.gateClass;
    if (typeof gateClass !== 'string' || gateClass.length === 0) {
      throw new Error(`the ladder gate '${name}' declares no gate class to admit evidence under`);
    }
    return gateClass;
  });
}

function statement(text: string): { statement: string } {
  return { statement: text };
}

/**
 * The distinct ladder cells of the batch tasks, in one fixed order.
 * The pattern statements of the capsule and the replay key of the compilation both use this list, so they state the same terms.
 */
export function ladderCells(batch: DelegationBatch): readonly BatchTaskVerification[] {
  const cells = new Map<string, BatchTaskVerification>();
  for (const task of batch.tasks) {
    const key = `${task.verification.riskTier}|${task.verification.boundaryTouching}`;
    if (!cells.has(key)) cells.set(key, task.verification);
  }
  return [...cells.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, cell]) => cell);
}

/**
 * One statement for each ladder cell in the batch. Each statement names the gates that settlement runs for that ladder cell.
 * They are the gates of the policy sequence that the settlement segment runs, less the gates that the config disables.
 * The capsule binds them as knowledge, so the harness can tell each worker how settlement judges its work.
 */
function verificationPatterns(
  batch: DelegationBatch,
  sequenceOf: CompileCapsuleInput['verificationSequence'],
  disabledGates: readonly string[],
): { statement: string }[] {
  const disabled = new Set(disabledGates);
  return ladderCells(batch).map((cell) => {
    const gates = sequenceOf(cell.riskTier, cell.boundaryTouching).filter(
      (gate) => SEGMENT_GATES.has(gate) && !disabled.has(gate),
    );
    const prefix = `A task at riskTier=${cell.riskTier}, boundaryTouching=${cell.boundaryTouching} is verified at settlement by`;
    return statement(gates.length > 0 ? `${prefix}: ${gates.join(', ')}.` : `${prefix} no gate.`);
  });
}

/**
 * The statement that tells each worker where its worktree starts. Every task of the batch has the same base and the same commit.
 * Settlement refuses a worktree whose HEAD does not hold the commit, so the statement names the rule with the commit.
 */
function forkStatement(baseRef: string, baseCommit: string): { statement: string } {
  return statement(
    `Each task forks from ${baseRef} at ${baseCommit}. Settlement refuses a worktree that does not hold ${baseCommit}.`,
  );
}

/**
 * Cuts a text to a limit. A cut text ends with the cut mark, and the mark counts in the limit.
 * The cut does not split a surrogate pair, so the text stays well formed.
 */
function cutTo(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const end = limit - CUT_MARK.length;
  const last = text.charCodeAt(end - 1);
  const kept = last >= 0xd800 && last <= 0xdbff ? end - 1 : end;
  return `${text.slice(0, kept)}${CUT_MARK}`;
}

/**
 * The statement of one accepted change. It names the design version, the actor, the proposed change and the deviation.
 * Each text has its own limit, so a long text cannot push another text out.
 * Each text is in JSON quotes. Thus the statement is one line, and the words of the worker have clear bounds.
 */
function designChangeStatement(revision: DesignRevised, change: AcceptedDesignChange): string {
  const quoted = (text: string, limit: number): string => JSON.stringify(cutTo(text, limit));
  return (
    `Design version ${revision.nextDesignVersion} holds an accepted change. ` +
    `Decided by ${quoted(change.actor, DESIGN_CHANGE_ACTOR_LIMIT)}. ` +
    (change.proposedChange !== undefined
      ? `Proposed change: ${quoted(change.proposedChange, DESIGN_CHANGE_TEXT_LIMIT)}. `
      : '') +
    `Deviation: ${quoted(change.statement, DESIGN_CHANGE_TEXT_LIMIT)}.`
  );
}

type DesignChangeStatements =
  | { readonly ok: true; readonly statements: readonly { statement: string }[] }
  | { readonly ok: false; readonly refusal: PrepareRefusal };

/**
 * The statements of the accepted design changes: one for each bound change, in selection order.
 * One more statement counts the changes that the capsule does not state.
 * The compilation is refused when the input lacks a change that the selection asks for.
 * Thus a capsule never states a placeholder.
 */
function designChangeStatements(
  input: CompileCapsuleInput,
  batchTaskIds: readonly string[],
): DesignChangeStatements {
  const selection = selectDesignChanges(input.designRevisions, batchTaskIds, input.acceptedChanges);
  if (!selection.complete) {
    return {
      ok: false,
      refusal: {
        code: 'REVISION_UNREADABLE',
        message:
          `the revision to design version ${selection.unread.nextDesignVersion} names the accepted deviation ` +
          `${JSON.stringify(selection.lacking)}, and the compilation was not given that change, so the capsule ` +
          'cannot state it',
      },
    };
  }
  const statements = selection.bound.map(({ revision, change }) =>
    statement(designChangeStatement(revision, change)),
  );
  if (selection.leftOut > 0) {
    statements.push(
      statement(
        `${selection.leftOut} more accepted design change(s) are not stated in this capsule. ` +
          'The design.revised rows of the workflow stream name each one.',
      ),
    );
  }
  return { ok: true, statements };
}

/** The most invariant ids that the review context of a critic stage pins. The capsule schema has the same bound. */
const REVIEW_INVARIANT_ID_LIMIT = 64;

/** The ids of the critic catalog that the authority binds, once each and sorted. An entry that the binder skips is not pinned. */
function reviewInvariantIdsOf(authority: ExarchosCapsuleAuthorityV1, catalog: readonly CatalogInvariant[]): string[] {
  const bound = new Set(authority.invariants.flatMap((invariant) => invariant.id === undefined ? [] : [invariant.id]));
  return [...new Set(catalog.map((entry) => entry.id))].filter((id) => bound.has(id)).sort();
}

/**
 * The stage list of a compiler 9 capsule. The task-batch stage names the step of the batch.
 * The critic stage pins the review context: the computeVerdict rule, the ids of the critic catalog and the critic result contract.
 * The caller refuses the compilation when the critic catalog holds more ids than the limit, so no id is left out.
 */
function capsuleStagesOf(
  stepId: string,
  located: readonly LocatedStage[] | undefined,
  invariantIds: readonly string[],
  auditIds: ReadonlySet<string>,
): CapsuleStage[] {
  const auditInvariantIds = invariantIds.filter((id) => auditIds.has(id));
  const stages = located ?? [{ kind: 'task-batch', stepId }];
  return stages.map((stage): CapsuleStage => {
    if (stage.kind === 'document') {
      return { kind: 'document', stageId: stage.stepId, stepId: stage.stepId, fact: stage.fact ?? 'validation.docsUpdated' };
    }
    if (stage.kind === 'critic') {
      return {
        kind: 'critic', stageId: stage.stepId, stepId: stage.stepId,
        reviewContext: {
          acceptance: { rule: 'compute-verdict-v1', maxHigh: 0, blockOnReason: true },
          invariantIds: [...invariantIds],
          ...(auditInvariantIds.length === 0 ? {} : { auditInvariantIds }),
          resultContractRef: CRITIC_RESULT_CONTRACT_REF,
        },
      };
    }
    return { kind: stage.kind, stageId: stage.stepId, stepId: stage.stepId };
  });
}

/** The success criterion that a critic, verify, document or boundary stage adds to a staged capsule. */
function stageCriterion(stage: CapsuleStage): string | undefined {
  if (stage.kind === 'verify') {
    return `The integration suite passes at the observed integration tip, which contains each accepted task head ('${stage.stageId}').`;
  }
  if (stage.kind === 'document') {
    return `A document claim for the stage '${stage.stageId}' lists the produced paths, and each path exists in the tree of the claimed head.`;
  }
  if (stage.kind === 'critic') {
    return `The critic stage '${stage.stageId}' returns an APPROVED verdict for the observed integration tip.`;
  }
  if (stage.kind === 'boundary') {
    return `The integration ref contains each accepted task head, and the integration suite passes at its tip ('${stage.stageId}').`;
  }
  return undefined;
}

/**
 * Compiles one delegation batch, or refuses it.
 * The completion predicate is the task-completion condition, parsed through the capsule condition schema, so the declares block matches the node the capsule carries.
 * The steps that follow the steps of the batch tasks in the pinned definition become non-goals, in kernel order.
 * The capsule binds the authority of the pinned definition, and the compilation is refused when the capsule schema refuses that authority.
 * The identity carries the id of the design version, which is the revision counter of the stream.
 * The settlement contract freezes the terms of each task with its base commit, so settlement does not read them from the claim.
 *
 * The design source is a provenance source, and it is not part of the identity. It digests the bytes of a readable record, else the reference.
 * The settlement contract also pins the scope and the verification profile, and the patterns state where each task forks from.
 * The rationale states the design of record, and then the accepted changes that the revision rows name.
 * The digest of the revision rows is a provenance source, and a stream with no revision has no such source.
 */
export function compileDelegationCapsule(input: CompileCapsuleInput): CompileOutcome {
  const { workflowId, capsuleVersion, lowered, batch, designRef, pin } = input;

  const definitionAuthority = ExarchosCapsuleAuthorityV1Schema.safeParse(lowered.definition.authority);
  if (!definitionAuthority.success) {
    return {
      ok: false,
      refusal: {
        code: 'CAPSULE_UNSOUND',
        message:
          `the authority of the '${lowered.workflowType}' definition does not satisfy the published capsule contract ` +
          '(finding: authority): ' +
          definitionAuthority.error.issues
            .map((issue) => `${['authority', ...issue.path.map(String)].join('.')}: ${issue.message}`)
            .join('; '),
      },
    };
  }
  const criticCatalog = input.invariantPolicy === undefined ? input.criticCatalogInvariants ?? []
    : input.invariantPolicy.rules.map(rule => ({ id: rule.id, summary: rule.summary,
      audit: rule.enforcement.mode === 'audit' }));
  const authority = bindCatalogInvariants(bindCatalogInvariants(definitionAuthority.data, input.catalogInvariants),
    [...(input.criticCatalogInvariants ?? []), ...criticCatalog]);

  const condition = EdgeConditionNodeSchema.parse(TASKS_COMPLETE_CONDITION.node);
  const facts: { ref: string; at: string }[] = [];
  const events: { ref: string; at: string }[] = [];
  collectConditionRefs(condition, 'condition', facts, events);
  const declaredFields: Record<string, 'string' | 'number' | 'boolean'> = {};
  for (const fact of facts) {
    const type = FACT_DECLARATION.fields[fact.ref];
    if (type !== undefined) declaredFields[fact.ref] = type;
  }

  const policy = compilerPolicy(input.compilerVersion);
  const firstStep = batch.tasks[0]?.stepId ?? input.stages?.[0]?.stepId ?? '';
  const taskStageKind = input.stages?.[0]?.kind === 'single-agent' ? 'single-agent' : 'task-batch';
  const invariantIds = reviewInvariantIdsOf(authority, criticCatalog);
  if (policy.stages && invariantIds.length > REVIEW_INVARIANT_ID_LIMIT) {
    return {
      ok: false,
      refusal: {
        code: 'CAPSULE_UNSOUND',
        message:
          `the critic stage pins at most ${REVIEW_INVARIANT_ID_LIMIT} invariant ids, and the catalog of the critic step holds ${invariantIds.length}. ` +
          'Remove invariants from the catalog, or split the catalog, so that the critic checks each bound invariant',
      },
    };
  }
  const auditIds = new Set(criticCatalog.filter((entry) => entry.audit).map((entry) => entry.id));
  const stages = policy.stages ? capsuleStagesOf(firstStep, input.stages, invariantIds, auditIds) : undefined;
  const criticStage = stages?.find((stage) => stage.kind === 'critic');
  if ((criticStage?.reviewContext.auditInvariantIds?.length ?? 0) > MAX_CRITIC_AUDIT_INVARIANTS) {
    return { ok: false, refusal: {
      code: 'CAPSULE_UNSOUND',
      message: `the critic stage can pin at most ${MAX_CRITIC_AUDIT_INVARIANTS} audit invariants alongside the review checklist`,
    } };
  }
  const stageIds = new Set(stages?.map((stage) => stage.stageId));
  const collision = batch.tasks.find((task) => stageIds.has(task.taskId));
  if (collision !== undefined) {
    return { ok: false, refusal: {
      code: 'CAPSULE_UNSOUND',
      message: `Task id '${collision.taskId}' matches a workflow stage id. Rename the task in the design and approve the updated file.`,
    } };
  }
  const terminalSteps = new Set(lowered.definition.steps.filter((step) => step.isTerminal).map((step) => step.stepId));
  const batchSteps = new Set([...batch.tasks.map((task) => task.stepId), ...(stages ?? []).map((stage) => stage.stepId)]);
  const downstream = [
    ...new Set(
      lowered.definition.transitions
        .filter((t) => batchSteps.has(t.fromStepId) && !batchSteps.has(t.toStepId))
        .filter((t) => stages === undefined || !terminalSteps.has(t.toStepId))
        .map((t) => t.toStepId),
    ),
  ];

  const fullGraph = policy.immutable;
  const resultFields = delegatedTaskResultFields();
  const dependentTaskIds = new Set(batch.dependencies.map(edge => edge.to));
  const batchTaskIds = batch.tasks.map((task) => task.taskId);

  const designChanges = designChangeStatements(input, batchTaskIds);
  if (!designChanges.ok) return { ok: false, refusal: designChanges.refusal };

  const sources = [
    { sourceId: 'workflow-definition', digest: lowered.definitionVersion },
    { sourceId: 'plan-tasks', digest: contentDigest(batch) },
    { sourceId: 'authority', digest: contentDigest(authority) },
    ...(designRef === undefined
      ? []
      : input.designRecordDigest !== undefined
        ? [{ sourceId: DESIGN_RECORD_SOURCE_ID, digest: input.designRecordDigest }]
        : [{ sourceId: DESIGN_REFERENCE_SOURCE_ID, digest: contentDigest(designRef) }]),
    ...(input.designRevisions.length > 0
      ? [{ sourceId: DESIGN_REVISIONS_SOURCE_ID, digest: contentDigest(input.designRevisions) }]
      : []),
  ];

  const document = {
    capsuleSchemaVersion: '1',
    identity: {
      workflowId,
      definitionVersion: lowered.definitionVersion,
      designVersion: designVersionId(input.designVersion),
      capsuleVersion,
    },
    intent: {
      goals: [
        statement(
          batch.tasks.length === 0
            ? `Complete the ${stages?.length ?? 0} stage(s) of workflow '${workflowId}'.`
            : `Complete the ${batch.tasks.length} outstanding task(s) of workflow '${workflowId}'.`,
        ),
      ],
      nonGoals: downstream.map((step) =>
        statement(`The work of the '${step}' step, which follows this batch.`),
      ),
      successCriteria: [
        ...batchTaskIds.map((taskId) =>
          statement(`Task '${taskId}' returns a result this capsule's settlement contract accepts.`),
        ),
        ...(stages ?? []).flatMap((stage) => {
          const criterion = stageCriterion(stage);
          return criterion === undefined ? [] : [statement(criterion)];
        }),
      ],
    },
    authority,
    graph: {
      tasks: batch.tasks.map((task) => ({
        taskId: task.taskId, title: task.title, stepId: task.stepId,
        ...(fullGraph ? { stage: { kind: taskStageKind, stepId: task.stepId }, taskContext: task.taskContext } : {}),
      })),
      dependencies: batch.dependencies.map((edge) => ({ ...edge })),
      joins: batch.joins.map((join) => ({
        joinId: join.joinId, waitsFor: [...join.waitsFor], mode: 'all',
        ...(fullGraph && join.forTaskId !== undefined ? { forTaskId: join.forTaskId } : {}),
      })),
      completionPredicate: {
        condition,
        declares: { fields: declaredFields, events: [...new Set(events.map((event) => event.ref))] },
      },
      ...(stages === undefined ? {} : { stages }),
    },
    contracts: {
      taskInputs: {},
      taskResults: Object.fromEntries(batchTaskIds.map((taskId) => [taskId,
        fullGraph && dependentTaskIds.has(taskId)
          ? [...resultFields, { name: 'forkCommit', type: 'string', required: true }]
          : resultFields,
      ])),
      evidenceKinds: delegatedEvidenceKinds(),
      deviationEnvelope: {
        allowedDeviationKinds: [...DELEGATION_DEVIATION_KINDS],
        materialDeviationKinds: [...DELEGATION_MATERIAL_DEVIATION_KINDS],
        requiresApproval: true,
      },
    },
    knowledge: {
      mode: 'eager',
      rationale: [
        ...(designRef !== undefined ? [statement(`The design of record is ${designRef}.`)] : []),
        ...designChanges.statements,
      ],
      patterns: [
        ...verificationPatterns(batch, input.verificationSequence, input.disabledGates ?? []),
        ...(pin !== undefined ? [forkStatement(input.baseRef, pin.baseCommit)] : []),
      ],
      glossary: [],
    },
    ...(input.executionProfile.capabilities.length > 0
      ? { executionProfile: { capabilities: [...input.executionProfile.capabilities] } }
      : {}),
    provenance: {
      sources,
      compiledAt: input.compiledAt,
      compilerVersion: input.compilerVersion,
    },
    settlementContract: {
      requiredResults: [...batch.requiredResults],
      ...(fullGraph ? { verificationMode: 'immutable-task-diff-v1' } : {}),
      taskVerification: Object.fromEntries(
        batch.tasks.map((task) => [
          task.taskId,
          {
            ...task.verification,
            baseRef: input.baseRef,
            ...(pin !== undefined ? { baseCommit: pin.baseCommit } : {}),
          },
        ]),
      ),
      ...(pin !== undefined ? { scope: { ...pin.scope } } : {}),
      ...(input.skipPhases !== undefined || input.compilerVersion === PREPARE_COMPILER_VERSION || fullGraph
        ? { skipPhases: [...(input.skipPhases ?? [])] }
        : {}),
      ...(input.verificationProfile !== undefined ? { verificationProfile: input.verificationProfile } : {}),
      ...(input.invariantPolicy === undefined ? {} : { invariantPolicy: input.invariantPolicy }),
      ...(input.invariantPolicyApproval === undefined ? {} : { invariantPolicyApproval: input.invariantPolicyApproval }),
      ...(input.verificationProfileApproval === undefined ? {} : { verificationProfileApproval: input.verificationProfileApproval }),
      ...(policy.integration && input.integrationRef !== undefined && batch.tasks.length > 0 ? { integration: { ref: input.integrationRef } } : {}),
    },
  };

  const parsed = ExarchosCapsuleV1Schema.safeParse(document);
  if (!parsed.success) {
    return {
      ok: false,
      refusal: {
        code: 'CAPSULE_UNSOUND',
        message:
          'the compiled capsule does not satisfy the published capsule contract: ' +
          parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
      },
    };
  }

  const references = resolveCapsuleReferences(parsed.data, { definition: lowered.definition });
  if (!references.ok) {
    return {
      ok: false,
      refusal: {
        code: 'CAPSULE_UNSOUND',
        message:
          'the compiled capsule does not resolve against the definition it pins: ' +
          references.violations.map((v) => `${v.at}: ${v.message}`).join('; '),
      },
    };
  }

  if (fullGraph && !preparedDetailDeliverable(parsed.data)) {
    return { ok: false, refusal: { code: 'CAPSULE_UNSOUND', message: 'A complete task cannot fit the bounded prepared detail response.' } };
  }
  return { ok: true, capsule: parsed.data };
}
