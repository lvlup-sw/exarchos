/**
 * The refusal codes of `prepare` and the receipt it returns.
 * Document synchronization can fail after a bootstrap claim commits.
 * The message of a refusal names its cause and the recovery.
 */

import type { RemitCapsuleV1 } from '../../contract/capsule/remit-capsule.js';
import type { BundleRefV1 } from '../../events/bundle/digest-references.js';
import type { CheckLimit } from '../../workflow/design-record/decision-check.js';
import type { PlanFinding } from '../../workflow/design-record/validate.js';

import type { PrepareRefusalCode } from '../../contract/error-families.js';
export { PREPARE_REFUSAL_CODES, type PrepareRefusalCode } from '../../contract/error-families.js';

import type { CapsuleDiffFlag, CapsuleDiffReport } from '../../workflow/capsule/capsule-diff.js';

export interface PrepareRefusal {
  readonly code: PrepareRefusalCode;
  readonly message: string;
  readonly planFindings?: readonly PlanFinding[];
  /** The flags of a refused capsule diff. */
  readonly diffFlags?: readonly CapsuleDiffFlag[];
}

/**
 * The recompile that a continuation prepare recorded, as its receipt names it. The versions and
 * the two task lists are those of the `capsule.recompiled` row. The capsule that the receipt
 * carries is the recompiled one.
 */
export interface PreparedRecompile {
  /** The capsule version of the latest prepared record before this prepare. */
  readonly priorCapsuleVersion: number;
  /** The design version before the first revision that this prepare is the continuation of. */
  readonly priorDesignVersion: number;
  /** The design version after the last of those revisions. The capsule is compiled under it. */
  readonly nextDesignVersion: number;
  /** The tasks that those revisions name, each one once, sorted. */
  readonly declaredTasks: readonly string[];
  /** The unfinished tasks that the change reaches, in plan order. A later prepare compiles each one that is not ready. */
  readonly invalidatedTasks: readonly string[];
}

/** One decision of the plan that did not fit in the bound list of one task. */
export interface UnboundDecision {
  readonly taskId: string;
  readonly decisionId: string;
}

/** One limit of the input domain of a `testgen` check that no case of the approved table covers. */
export type UncoveredCheckLimit = { readonly decisionId: string } & CheckLimit;

/**
 * The binding of the decisions of a typed plan, as the receipt names it.
 * The counts are the decisions of the approved plan by status. `unbound` names each decision that
 * reached a task and did not fit in its list, in plan order.
 * `uncovered` names each limit of a check domain that the table does not cover. It is present only when one limit is not covered.
 */
export interface PreparedDecisionBinding {
  readonly approved: number;
  readonly answered: number;
  readonly delegated: number;
  readonly unbound: readonly UnboundDecision[];
  readonly uncovered?: readonly UncoveredCheckLimit[] | undefined;
}

/** What one `prepare` call returns: the capsule, and how to find it again. */
export interface PreparedCapsuleReceipt {
  readonly operationId: string;
  readonly streamId: string;
  readonly workflowId: string;
  readonly capsuleVersion: number;
  /** The capsule's content address. Settlement refuses a capsule that does not match it. */
  readonly capsuleDigest: string;
  readonly definitionVersion: string;
  readonly capsule: RemitCapsuleV1;
  readonly tailSequence: number;
  /**
   * Optional because a replay returns the receipt stored in the claim.
   * A claim that an older build wrote must not become an adapter error.
   */
  readonly bundleRefs?: readonly [BundleRefV1, ...BundleRefV1[]];
  /**
   * On the first prepare after a design revision: the recompile that it recorded. It is present
   * exactly when the commit of this capsule held a `capsule.recompiled` row. A replay repeats it.
   */
  readonly recompile?: PreparedRecompile;
  /** On a continuation: the section-grouped delta from the prior capsule. It carries no flag, because a flag refuses the commit. */
  readonly capsuleDiff?: CapsuleDiffReport;
  /** The binding of the plan decisions. It is present exactly when the approved plan has a decisions list. */
  readonly decisions?: PreparedDecisionBinding;
  /**
   * The streams whose design unit store is not complete: this stream, and each earlier workflow that a `supersedes` value names.
   * It is present only when one of them lacks the units of a prepared row, so a reader knows that the store misses units.
   */
  readonly designUnits?: {
    readonly incomplete: readonly { readonly streamId: string; readonly reason: string; readonly capsuleVersion?: number | undefined }[];
  };
}
