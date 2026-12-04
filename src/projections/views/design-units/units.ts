/**
 * The design units of one prepared bundle, in the shapes of the Strategos unit contract.
 * Each requirement, task, decision and headed section of the stored design record is one unit.
 * A reference is `<feature>#<id>@<design version>`. The digest of a unit is the digest of its text.
 * A bundle with no typed design record, or with a design version of another form, has no units.
 */
import {
  DesignUnitLinkV1Schema,
  DesignUnitV1Schema,
  type DesignUnitLinkV1,
  type DesignUnitV1,
} from '@lvlup-sw/strategos-contracts';
import { contentDigest } from '../../../contract/capsule/capsule-digest.js';
import type { PreparedBundleV1 } from '../../../contract/capsule/prepared-bundle.js';
import { readDesignRecord } from '../../../workflow/design-record/read.js';
import { boundDecisionText, delegatedDecisionStatement, designUnitReference } from '../../../workflow/design-record/schema.js';
import { designSectionsOf } from '../../../workflow/design-record/sections.js';

/** The units of earlier workflows that one unit of the plan supersedes, as the plan writes them. */
export interface WrittenSupersedes {
  readonly from: string;
  readonly references: readonly string[];
}

/** The units and links of one design version of one stream, and the `supersedes` entries of the plan. */
export interface PreparedDesignUnits {
  readonly designVersion: number;
  readonly units: readonly DesignUnitV1[];
  readonly links: readonly DesignUnitLinkV1[];
  readonly supersedes?: readonly WrittenSupersedes[];
}

/** The number of a capsule design version id, such as 2 for `design-v2`. */
export function designVersionNumber(id: string): number | undefined {
  const match = /^design-v([1-9][0-9]{0,8})$/.exec(id);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** The digest of a unit text in the contract form. It is the digest that a bound decision of the capsule holds. */
function unitDigest(text: string): string {
  return `sha256:${contentDigest(text)}`;
}

/** The text of a task: its instructions and its acceptance lines. */
function taskText(instructions: string, acceptance: readonly string[]): string {
  return `${instructions}\n\nAcceptance:\n${acceptance.map(line => `- ${line}`).join('\n')}`;
}

/** The units and links of a prepared bundle, or `undefined` when the bundle holds no typed design record. */
export function designUnitsOfBundle(feature: string, bundle: PreparedBundleV1): PreparedDesignUnits | undefined {
  const record = bundle.designRecord;
  const designVersion = designVersionNumber(bundle.capsule.identity.designVersion);
  if (record === undefined || designVersion === undefined) return undefined;
  const read = readDesignRecord(Buffer.from(record.text, 'utf8'), record.reference);
  if (read.kind !== 'typed') return undefined;
  const { snapshot } = read;
  const text = record.text;
  const ref = (id: string) => designUnitReference(feature, id, designVersion);
  const base = (id: string, title: string, body: string) =>
    ({ reference: ref(id), feature, id, designVersion, title, text: body, digest: unitDigest(body) });
  const units: DesignUnitV1[] = [];
  const links: DesignUnitLinkV1[] = [];
  const supersedes: WrittenSupersedes[] = [];
  const supersede = (id: string, references: readonly string[] | undefined) => {
    if (references !== undefined && references.length > 0) supersedes.push({ from: ref(id), references });
  };
  for (const entry of snapshot.requirementSupersedes ?? []) supersede(entry.id, entry.supersedes);
  for (const task of snapshot.tasks) supersede(task.id, task.supersedes);
  for (const decision of snapshot.decisions ?? []) if (decision.status !== undefined) supersede(decision.id, decision.supersedes);
  const definitions = new Map(snapshot.definitions.map(definition => [definition.id, definition]));
  for (const id of snapshot.requirements) {
    const definition = definitions.get(id);
    const body = definition === undefined ? '' : text.slice(definition.bodySpan.start, definition.bodySpan.end).trim();
    units.push(DesignUnitV1Schema.parse({ kind: 'requirement', ...base(id, definition?.title ?? id, body) }));
  }
  for (const task of snapshot.tasks) {
    const touches = [...new Set([...task.files, ...task.testFiles])];
    units.push(DesignUnitV1Schema.parse({ kind: 'task', ...base(task.id, task.title, taskText(task.instructions, task.acceptance)), touches }));
    for (const requirement of task.implements) links.push(DesignUnitLinkV1Schema.parse({ kind: 'implements', from: ref(task.id), to: ref(requirement) }));
    for (const file of touches) links.push(DesignUnitLinkV1Schema.parse({ kind: 'touches', from: ref(task.id), to: file }));
  }
  for (const decision of snapshot.decisions ?? []) {
    const { status } = decision;
    if (status === undefined) continue;
    const body = status === 'delegated' ? delegatedDecisionStatement(decision) : boundDecisionText(decision);
    units.push(DesignUnitV1Schema.parse({
      kind: 'decision', ...base(decision.id, decision.question, body), status, question: decision.question,
      default: decision.default, appliesTo: decision.appliesTo.map(ref), round: decision.round,
      ...(status === 'answered' ? { answer: decision.answer } : {}),
    }));
    for (const target of decision.appliesTo) links.push(DesignUnitLinkV1Schema.parse({ kind: 'appliesTo', from: ref(decision.id), to: ref(target) }));
  }
  const taken = new Set(units.map(unit => unit.id));
  for (const section of designSectionsOf(text, taken)) {
    units.push(DesignUnitV1Schema.parse({ kind: 'section', ...base(section.id, section.title, section.text) }));
  }
  return { designVersion, units, links, ...(supersedes.length === 0 ? {} : { supersedes }) };
}
