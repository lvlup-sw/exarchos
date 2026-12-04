/**
 * The check of each `supersedes` value of a plan against the design unit store.
 * A value names a unit of an earlier workflow. A value that names no unit of the store, or a unit of the same workflow, is a finding.
 * A later design version of the same workflow marks its own changed units as `revised`, so a plan does not supersede them.
 * A value can name no unit of a stream whose store is not complete. That value gets its own finding with the reason and the capsule version.
 */
import type { DesignUnitFoldPosition } from '../../../storage/sqlite/design-unit-rows.js';
import type { DesignRecordSnapshot, SourceSpan } from '../../../workflow/design-record/schema.js';
import type { PlanFinding } from '../../../workflow/design-record/validate.js';
import { parseUnitReference, resolveUnitReference, type DesignUnitRowsOf } from './store.js';

/** One plan entry with a `supersedes` list, and the ids that a finding about it names. */
interface SupersedingEntry {
  readonly references: readonly string[];
  readonly span: SourceSpan;
  readonly named: Pick<PlanFinding, 'taskIds' | 'requirementIds' | 'decisionIds'>;
  readonly label: string;
}

/** Each requirement, task and decision of the plan that holds a `supersedes` list. */
function supersedingEntries(snapshot: DesignRecordSnapshot): SupersedingEntry[] {
  const definitions = new Map(snapshot.definitions.map(definition => [definition.id, definition.span]));
  const entries: SupersedingEntry[] = [
    ...(snapshot.requirementSupersedes ?? []).map(entry => ({ references: entry.supersedes,
      span: definitions.get(entry.id) ?? snapshot.planSpan, named: { taskIds: [], requirementIds: [entry.id] }, label: `Requirement ${entry.id}` })),
    ...snapshot.tasks.map(task => ({ references: task.supersedes ?? [], span: task.span,
      named: { taskIds: [task.id], requirementIds: [] }, label: `Task ${task.id}` })),
    ...(snapshot.decisions ?? []).map(decision => ({ references: decision.supersedes ?? [], span: decision.span,
      named: { taskIds: [], requirementIds: [], decisionIds: [decision.id] }, label: `Decision ${decision.id}` })),
  ];
  return entries.filter(entry => entry.references.length > 0);
}

/** True when the plan holds at least one `supersedes` value. A plan with none needs no read of the store. */
export function planSupersedesUnits(snapshot: DesignRecordSnapshot): boolean {
  return supersedingEntries(snapshot).length > 0;
}

/** Each other workflow that a `supersedes` value of the plan of `streamId` names. */
export function supersededFeatures(snapshot: DesignRecordSnapshot, streamId: string): string[] {
  const features = supersedingEntries(snapshot).flatMap(entry => entry.references)
    .map(reference => parseUnitReference(reference)?.feature)
    .filter((feature): feature is string => feature !== undefined && feature !== streamId);
  return [...new Set(features)];
}

/**
 * How the check reads the store.
 * `asOf` is the time of the commit, so the check resolves each value as the commit does.
 * `foldOf` gives the fold position of a stream, so a finding can say that the store of the target stream is not complete.
 */
export interface SupersedesCheckOptions {
  readonly asOf?: string;
  readonly foldOf?: (feature: string) => DesignUnitFoldPosition | undefined;
}

/** The text of a fold position that is not complete. It names the capsule version of the first row that the fold did not read, and the reason. */
function incompleteText(position: DesignUnitFoldPosition): string {
  const row = position.capsuleVersion === undefined ? 'a prepared row' : `capsule v${position.capsuleVersion}`;
  return `${row} cannot be read (${position.reason ?? 'no reason recorded'})`;
}

/** The findings of each `supersedes` value of the plan of `streamId` that names no unit of an earlier workflow in the store. */
export function supersedesFindings(
  snapshot: DesignRecordSnapshot, streamId: string, rowsOf: DesignUnitRowsOf, options: SupersedesCheckOptions = {},
): PlanFinding[] {
  const findings: PlanFinding[] = [];
  for (const entry of supersedingEntries(snapshot)) {
    for (const reference of entry.references) {
      const feature = parseUnitReference(reference)?.feature;
      if (feature === streamId) {
        findings.push({ code: 'SUPERSEDES_OWN_WORKFLOW', ...entry.named, span: entry.span,
          message: `${entry.label} supersedes ${reference}, a unit of the same workflow. A later design version revises its own units.` });
      } else if (resolveUnitReference(rowsOf, reference, options.asOf) === undefined) {
        const position = feature === undefined ? undefined : options.foldOf?.(feature);
        if (feature !== undefined && position !== undefined && !position.complete) {
          findings.push({ code: 'SUPERSEDES_STORE_INCOMPLETE', ...entry.named, span: entry.span,
            message: `${entry.label} supersedes ${reference}, but the unit store of '${feature}' is not complete: ${incompleteText(position)}. `
              + 'The unit can be in that capsule. Restore the custody of its bundle, or remove the value.' });
        } else {
          findings.push({ code: 'UNKNOWN_SUPERSEDES', ...entry.named, span: entry.span,
            message: `${entry.label} supersedes ${reference}, which names no unit of the store.` });
        }
      }
    }
  }
  return findings;
}
