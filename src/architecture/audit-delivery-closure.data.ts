/**
 * Audit-delivery obligations, kept as policy data. `audit-delivery-closure.ts`
 * decides nothing. It only reports whether each obligation here is met.
 *
 * An obligation names a delivered field that a reader must act on. An action payload or a capsule stage delivers it.
 * The producer contract must declare the field and its enumerator as typed, required properties.
 * Each reader document must name the producer, the field, the enumerator, and the re-entry seam inside one section.
 * The guard checks both places against this record, so a rename in either place fails the guard.
 *
 * The re-entry seam is where the judgment of the reader lands so that it changes an
 * outcome. An instruction to read a field is not an instruction to act.
 */

/** Where an audit-mode judgment must be re-entered so that it changes an outcome. */
export interface AuditReentrySeam {
  /** The action that consumes the judgment (`settle`). */
  readonly action: string;
  /** The parameter carrying it (`critic`, the critic claim). */
  readonly parameter: string;
}

/**
 * A re-entry seam that the guard also checks against the input schema of the consuming action.
 * The parameter must declare the claim field, so a rename of the claim field fails the guard.
 */
export interface ClaimReentrySeam extends AuditReentrySeam {
  /** Census id of the consuming declaration — `<tool>.<action>`. */
  readonly declarationId: string;
  /** The property of the parameter that holds the answers (`dimensionResults`). */
  readonly claimField: string;
}

/** The fields that every delivery obligation has, whatever delivers the field. */
interface AuditDeliveryObligationBase {
  /** Stable id, so a finding can be traced back to the record that produced it. */
  readonly id: string;
  /** The delivered property that carries what the reader must judge. */
  readonly field: string;
  /**
   * The property that lists what the reader must answer.
   * Without this list, nobody can tell "I read it" from "I answered all of it".
   */
  readonly enumerator: string;
  /**
   * Repo-relative reader documents that must carry the instruction. They are
   * `content/**` sources, never rendered outputs, because the build regenerates
   * the rendered tree from the sources.
   */
  readonly readers: readonly string[];
  /** One line that says what the reader must do. The guard output quotes it. */
  readonly expectation: string;
}

/** An obligation whose field is a property of the success-branch `data` of an action. */
export interface ActionPayloadObligation extends AuditDeliveryObligationBase {
  readonly delivery: 'action-payload';
  /** Census id of the producing declaration — `<tool>.<action>`. */
  readonly declarationId: string;
  /** The action name as a reader document spells it. */
  readonly actionName: string;
  /** Where the judgment lands. See the module header. */
  readonly reentry: AuditReentrySeam;
}

/**
 * An obligation whose field is a property of one stage kind of the compiled capsule.
 * The enumerator is a property of the field, and a reader names the two as one dotted path.
 */
export interface CapsuleStageObligation extends AuditDeliveryObligationBase {
  readonly delivery: 'capsule-stage';
  /** The `kind` of the capsule stage that carries the field (`critic`). */
  readonly stageKind: string;
  /** The decoder accepts an absent enumerator as an empty list. */
  readonly absentEnumeratorMeansEmpty?: true;
  /** Where the judgment lands, bound to the input schema of the consuming action. */
  readonly reentry: ClaimReentrySeam;
}

/** One delivery obligation: a delivered field that a reader must act on, and the reader documents that must carry the instruction. */
export type AuditDeliveryObligation = ActionPayloadObligation | CapsuleStageObligation;

/**
 * Every delivery obligation in force. The literal uses `satisfies` because the
 * cast census counts `as const` as a type assertion.
 *
 * The capsule delivers the audit-mode invariant ids on the critic stage, and the reviewer answers them in the critic claim of settle.
 * The id keeps its old name, so a finding stays traceable across the move from the gate payload to the capsule.
 */
export const AUDIT_DELIVERY_OBLIGATIONS: readonly AuditDeliveryObligation[] =
  Object.freeze([
    {
      id: 'invariant-conformance-audit-prompt',
      delivery: 'capsule-stage',
      stageKind: 'critic',
      field: 'reviewContext',
      enumerator: 'auditInvariantIds',
      absentEnumeratorMeansEmpty: true,
      reentry: {
        action: 'settle',
        parameter: 'critic',
        declarationId: 'exarchos_orchestrate.settle',
        claimField: 'dimensionResults',
      },
      readers: ['content/review/skills/review/SKILL.md'],
      expectation:
        'judge every id in reviewContext.auditInvariantIds against the diff and answer ' +
        'each one under its id in the dimensionResults of the critic claim that settle judges',
    },
  ]) satisfies readonly AuditDeliveryObligation[];

/**
 * The tokens that a reader instruction must contain. The list derives from the
 * obligation, so the rule has one authority and no hand-kept copy.
 */
export function requiredDirectiveTokens(
  obligation: AuditDeliveryObligation,
): readonly string[] {
  if (obligation.delivery === 'capsule-stage') {
    return Object.freeze([
      obligation.stageKind,
      `${obligation.field}.${obligation.enumerator}`,
      obligation.reentry.action,
      obligation.reentry.parameter,
      obligation.reentry.claimField,
    ]);
  }
  return Object.freeze([
    obligation.actionName,
    obligation.field,
    obligation.enumerator,
    obligation.reentry.action,
    obligation.reentry.parameter,
  ]);
}
