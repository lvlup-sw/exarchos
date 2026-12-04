/**
 * The fold of one settlement into the design units of its design version.
 * Each task that the batch settles or leaves unresolved gets a result: claim status, evidence, verification, integration tip and choices.
 * Each decision that the batch reaches gets a result at a level.
 * The lifecycle table of the contract gives each new state from the facts of the unit.
 *
 * A `deviation.decided` row and a `design.revised` row of the same settle call change no state. Each adds a related row to the history of its tasks.
 * The settle commit and a rebuild read the same ledger row and the same settlement bundle, so the two give the same rows.
 *
 * A batch whose outcome does not verify changes no unit. Only the record names the unresolved tasks, as the settle verb wrote them.
 *
 * A stored settlement can hold blank text that the result contract refuses. The fold drops that text, so an old row never throws.
 */
import {
  DesignTaskClaimStatusV1Schema,
  DesignUnitResultV1Schema,
  DesignUnitV1Schema,
  DesignVerificationOutcomeV1Schema,
  type DesignChoiceV1,
  type DesignEvidenceV1,
  type DesignUnitResultV1,
  type DesignVerificationV1,
} from '@lvlup-sw/strategos-contracts';
import { z } from 'zod';
import { canonicalJson } from '../../../contract/request-context.js';
import { settlementOutcomeVerifies } from '../../../contract/settlement-outcomes.js';
import { BundleRefV1Schema, type BundleRefV1 } from '../../../events/bundle/digest-references.js';
import type {
  CommittedRow,
  DesignUnitFold,
  DesignUnitRelatedRow,
  DesignUnitResultRow,
  DesignUnitRowSet,
  DesignUnitStateRow,
} from '../../../storage/sqlite/design-unit-rows.js';
import { admitsUnitState, isTerminalState, nextUnitState, type UnitFacts } from './lifecycle.js';
import { designVersionNumber } from './units.js';

/** The ledger row of a settlement. Its bundle holds the claims and the verification of the batch. */
export const SETTLED_TYPE = 'execution.settled';

/** The state of a unit whose tasks are all settled. A requirement gets a result when the lifecycle table admits it. */
const SETTLED_STATE = 'settled';

/** The row of a decision round that decides one deviation. */
const DEVIATION_DECIDED_TYPE = 'deviation.decided';

/** The row of a decision round that revises the design for its accepted material deviations. */
const DESIGN_REVISED_TYPE = 'design.revised';

/** The row of a held round that proposes one deviation, with the tasks that it affects. */
const DEVIATION_PROPOSED_TYPE = 'deviation.proposed';

/** A text of one character or more. A stored row from before the result contract can hold only white space. */
const Text = z.string().min(1);

/** True when a text holds a character that is not white space, as the result contract requires. */
function isNonBlank(text: string): boolean {
  return /\S/.test(text);
}

/** The fields of a settlement record that the fold reads. */
const SettledRecordSchema = z.object({
  operationId: Text,
  unresolvedTasks: z.array(z.object({ taskId: Text })).optional(),
  bundleRefs: z.array(BundleRefV1Schema).optional(),
});

/** The fields of a settlement bundle that the fold reads. The settle verb owns the full shape. */
const SettledBundleSchema = z.object({
  capsule: z.object({ designVersion: Text, batchId: Text }),
  outcome: Text,
  acceptedTasks: z.array(Text),
  claims: z.array(z.object({
    taskId: Text,
    status: DesignTaskClaimStatusV1Schema.optional(),
    evidence: z.array(z.object({ kind: Text, ref: Text })),
    rationale: z.array(z.object({ delegatedDecision: Text, statement: Text, decision: Text.optional() })).optional(),
  })),
  verification: z.array(z.object({ taskId: Text, outcome: DesignVerificationOutcomeV1Schema, failedLeaf: Text.optional() })).optional(),
  integration: z.object({ tip: Text }).optional(),
});

/** One claim of a batch as the fold reads it. */
type SettledClaim = z.infer<typeof SettledBundleSchema>['claims'][number];

/**
 * The facts of one settlement that the fold reads, from its record and its bundle.
 * `accepted` and `unresolved` are empty when the outcome of the batch does not verify.
 */
export interface SettledBatch {
  readonly operationId: string;
  readonly batchId: string;
  readonly designVersion: number | undefined;
  readonly accepted: ReadonlySet<string>;
  readonly unresolved: ReadonlySet<string>;
  readonly claims: ReadonlyMap<string, SettledClaim>;
  readonly verification: ReadonlyMap<string, readonly DesignVerificationV1[]>;
  readonly integrationTip?: string;
}

/** The bundle reference of a settlement record, or `undefined` for a record from before settlement custody. */
export function settledBundleRefOf(record: unknown): BundleRefV1 | undefined {
  return SettledRecordSchema.parse(record).bundleRefs?.[0];
}

/**
 * The facts of one settlement. `record` is the payload of the ledger row and `bundle` the parsed JSON of its settlement bundle.
 * A task is unresolved only when the record names it. The settle verb names only the tasks of the findings of the `unresolved` class.
 * A stale, refused or held batch verifies nothing, so it accepts no task and leaves no task unresolved.
 * A record or a bundle that does not hold the fields throws.
 */
export function settledBatchOf(record: unknown, bundle: unknown): SettledBatch {
  const settled = SettledRecordSchema.parse(record);
  const document = SettledBundleSchema.parse(bundle);
  const verifies = settlementOutcomeVerifies(document.outcome);
  const verification = new Map<string, DesignVerificationV1[]>();
  for (const trace of document.verification ?? []) {
    const leaf = trace.failedLeaf !== undefined && isNonBlank(trace.failedLeaf) ? { failedLeaf: trace.failedLeaf } : {};
    const entry: DesignVerificationV1 = { outcome: trace.outcome, ...leaf };
    verification.set(trace.taskId, [...(verification.get(trace.taskId) ?? []), entry]);
  }
  return {
    operationId: settled.operationId,
    batchId: document.capsule.batchId,
    designVersion: designVersionNumber(document.capsule.designVersion),
    accepted: new Set(verifies ? document.acceptedTasks : []),
    unresolved: new Set(verifies ? (settled.unresolvedTasks ?? []).map(entry => entry.taskId) : []),
    claims: new Map(document.claims.map(claim => [claim.taskId, claim])),
    verification,
    ...(document.integration === undefined ? {} : { integrationTip: document.integration.tip }),
  };
}

/** The operation id of a ledger row payload, or `undefined` when it holds none. */
function operationIdOf(data: unknown): string | undefined {
  const parsed = z.object({ operationId: Text }).safeParse(data);
  return parsed.success ? parsed.data.operationId : undefined;
}

/** True when a row is a decision row or a revision row of the settle call `operationId`. */
export function isRelatedRow(row: CommittedRow, operationId: string): boolean {
  return (row.type === DEVIATION_DECIDED_TYPE || row.type === DESIGN_REVISED_TYPE) && operationIdOf(row.data) === operationId;
}

/** The tasks that each proposed deviation affects, by deviation id, from the `deviation.proposed` rows of a ledger. */
export function proposedDeviationsOf(rows: readonly CommittedRow[]): Map<string, readonly string[]> {
  const proposals = new Map<string, readonly string[]>();
  for (const row of rows) {
    if (row.type !== DEVIATION_PROPOSED_TYPE) continue;
    const parsed = z.object({ deviationId: Text, affectedTasks: z.array(Text).optional() }).safeParse(row.data);
    if (parsed.success) proposals.set(parsed.data.deviationId, parsed.data.affectedTasks ?? []);
  }
  return proposals;
}

/** One decision unit of a design version, as the fold reads it. */
interface VersionDecision {
  readonly reference: string;
  readonly id: string;
  readonly delegated: boolean;
}

/** The units of one design version, as the fold reads them. `tasks` maps the reference of each task to its id. */
interface VersionUnits {
  readonly tasks: ReadonlyMap<string, string>;
  readonly requirements: readonly string[];
  readonly decisions: readonly VersionDecision[];
}

/** The task, requirement and decision units of one design version of the rows, in the stored order. */
function unitsOfVersion(rows: DesignUnitRowSet, version: number): VersionUnits {
  const at = rows.units.filter(row => row.designVersion === version);
  const decisions = at.filter(row => row.kind === 'decision').map((row) => {
    const unit = DesignUnitV1Schema.parse(JSON.parse(row.unit));
    return { reference: row.reference, id: row.unitId, delegated: unit.kind === 'decision' && unit.status === 'delegated' };
  });
  return {
    tasks: new Map(at.filter(row => row.kind === 'task').map(row => [row.reference, row.unitId])),
    requirements: at.filter(row => row.kind === 'requirement').map(row => row.reference),
    decisions,
  };
}

/** The evidence of one claim, with each entry that has a blank kind or a blank reference left out. */
function evidenceOf(claim: SettledClaim | undefined): DesignEvidenceV1[] {
  return (claim?.evidence ?? []).filter(entry => isNonBlank(entry.kind) && isNonBlank(entry.ref));
}

/** The list with each entry one time by its canonical JSON, in the order of its first entry. */
function distinct<T>(entries: readonly T[]): T[] {
  return [...new Map(entries.map(entry => [canonicalJson(entry), entry])).values()];
}

/**
 * The choices that one claim states. A choice that names a decision unit of the design version names it by reference.
 * Any other choice keeps the capsule id of its delegated decision. A choice with a blank statement or a blank id is left out.
 */
function choicesOf(claim: SettledClaim | undefined, decisionRef: (id: string) => string | undefined): DesignChoiceV1[] {
  const stated = (claim?.rationale ?? []).filter(entry => isNonBlank(entry.statement) && isNonBlank(entry.delegatedDecision));
  return stated.map((entry) => {
    const reference = entry.decision === undefined ? undefined : decisionRef(entry.decision);
    return reference === undefined
      ? { delegatedDecision: entry.delegatedDecision, statement: entry.statement }
      : { decision: reference, statement: entry.statement };
  });
}

/**
 * The facts of one unit at a settlement row, by the fact names of the lifecycle table.
 * `tasks` are the tasks of the unit. `reached` holds the tasks that the batch accepts or leaves unresolved.
 * `stateOf` gives the state of a task in this stream after the row.
 * `choosers` holds the accepted tasks that state a choice for a decision. Each also counts as a reached task of that decision.
 */
function settledFacts(
  tasks: readonly string[], reached: ReadonlySet<string>, stateOf: (task: string) => string | undefined, choosers: ReadonlySet<string> = new Set(),
): SettledFacts {
  return {
    'batch.reachedTasks': new Set([...tasks.filter(task => reached.has(task)), ...choosers]).size,
    'tasks.count': tasks.length,
    'tasks.unresolved': tasks.filter(task => stateOf(task) === 'unresolved').length,
    'tasks.notSettled': tasks.filter(task => stateOf(task) !== 'settled').length,
  };
}

/** The facts of one unit at a settlement row. The names are the fact names of the lifecycle table. */
type SettledFacts = {
  readonly 'batch.reachedTasks': number;
  readonly 'tasks.count': number;
  readonly 'tasks.unresolved': number;
  readonly 'tasks.notSettled': number;
};

/** The new state rows, result rows and related rows of one fold step, and the state of each unit. */
class FoldStep {
  readonly states: DesignUnitStateRow[] = [];
  readonly results: DesignUnitResultRow[] = [];
  readonly related: DesignUnitRelatedRow[] = [];
  private readonly inStream = new Map<string, string>();
  private readonly changed = new Set<string>();
  private readonly other = new Map<string, string | undefined>();

  /**
   * `elsewhere` gives the terminal state of a unit in another stream as of the settlement row, or `undefined`.
   * The state of a unit in this stream is its terminal state when it has one, or else its newest state.
   */
  constructor(current: DesignUnitRowSet, private readonly trigger: CommittedRow, private readonly elsewhere: (reference: string) => string | undefined) {
    for (const state of current.states) {
      if (!isTerminalState(this.inStream.get(state.reference))) this.inStream.set(state.reference, state.state);
    }
  }

  /**
   * The state of a unit across streams. It is the state that this step set, if any.
   * Else it is the terminal state of another stream, or else the state of this stream.
   */
  stateOf(reference: string): string | undefined {
    if (this.changed.has(reference)) return this.inStream.get(reference);
    if (!this.other.has(reference)) this.other.set(reference, this.elsewhere(reference));
    return this.other.get(reference) ?? this.inStream.get(reference);
  }

  /**
   * The state of a unit in this stream after the rows that this step set so far.
   * The facts of a requirement and a decision read their tasks with it. A terminal state of a task in another stream does not count.
   */
  ownStateOf(reference: string): string | undefined {
    return this.inStream.get(reference);
  }

  /** Writes a state row when the lifecycle table gives a next state for `facts`. The settlement row is the trigger. */
  advance(reference: string, facts: UnitFacts): void {
    const state = nextUnitState(this.stateOf(reference), this.trigger.type, facts);
    if (state === undefined) return;
    this.inStream.set(reference, state);
    this.changed.add(reference);
    this.states.push({ reference, state, sequence: this.trigger.sequence, eventType: this.trigger.type, timestamp: this.trigger.timestamp });
  }

  /** Writes a related row: the ledger row `row` is in the history of the unit and does not change its state. */
  addRelated(reference: string, row: CommittedRow): void {
    this.related.push({ reference, sequence: row.sequence, eventType: row.type, timestamp: row.timestamp });
  }

  /**
   * Writes one result row that the settlement row set. The contract schema parses the result first.
   * A result that the contract refuses writes no row. Only a stored row from before the contract can give one, for example with a blank batch id.
   */
  addResult(result: DesignUnitResultV1): void {
    const parsed = DesignUnitResultV1Schema.safeParse(result);
    if (!parsed.success) return;
    this.results.push({ reference: parsed.data.reference, sequence: this.trigger.sequence, eventType: this.trigger.type,
      timestamp: this.trigger.timestamp, result: canonicalJson(parsed.data) });
  }
}

/**
 * The related rows of the decision rows and the revision row of one settle call, in the order of the ledger.
 * Only a prepare row and a settlement row change the state of a unit, so these rows write no state row.
 * A decided deviation adds a related row for each task that it affects, accepted or rejected.
 * A revision adds a related row for each task that it names. Only a later prepare marks a unit `revised`.
 */
function foldRelatedRows(step: FoldStep, version: VersionUnits, related: readonly CommittedRow[], proposals: ReadonlyMap<string, readonly string[]>): void {
  const taskRefs = new Map([...version.tasks].map(([reference, id]) => [id, reference]));
  for (const row of [...related].sort((a, b) => a.sequence - b.sequence)) {
    const tasks = row.type === DEVIATION_DECIDED_TYPE
      ? proposals.get(z.object({ deviationId: Text }).parse(row.data).deviationId) ?? []
      : row.type === DESIGN_REVISED_TYPE ? z.object({ affectedTasks: z.array(Text) }).parse(row.data).affectedTasks : [];
    for (const taskId of tasks) {
      const reference = taskRefs.get(taskId);
      if (reference !== undefined) step.addRelated(reference, row);
    }
  }
}

/**
 * One fold step: the rows after the settlement row `trigger` with the facts `batch`.
 * `related` holds the decision rows and the revision row of the same settle call. `proposals` gives the tasks of each proposed deviation.
 * A batch of a design version with no units leaves the rows as they are.
 * A batch that verifies nothing reaches no task and writes no state row. Only its decision rows and its revision row add related rows.
 *
 * A task gets a result when the batch holds its claim or its verification. A requirement gets a result when the table admits `settled` for its facts.
 * A decision gets a result when the batch accepts a task that it reaches, or when an accepted claim names it.
 * The level is `chosen` for a delegated decision with a choice, and `settled-under` for each other decision.
 *
 * The lifecycle table picks each state from the state of the unit before the row and its facts at the row.
 * The facts of the tasks come from the batch. The facts of a requirement and a decision come from the states of their tasks in this stream after the row.
 * `elsewhere` gives the terminal state of a unit in another stream as of the row, or `undefined`. That state is only the state before the row of the unit that the step advances.
 */
export function foldSettledUnits(
  current: DesignUnitRowSet, batch: SettledBatch, trigger: CommittedRow,
  related: readonly CommittedRow[], proposals: ReadonlyMap<string, readonly string[]>,
  elsewhere: (reference: string) => string | undefined = () => undefined,
): DesignUnitRowSet {
  if (batch.designVersion === undefined) return current;
  const version = unitsOfVersion(current, batch.designVersion);
  if (version.tasks.size === 0 && version.requirements.length === 0 && version.decisions.length === 0) return current;
  const step = new FoldStep(current, trigger, elsewhere);
  foldRelatedRows(step, version, related, proposals);
  const decisionRefs = new Map(version.decisions.map(decision => [decision.id, decision.reference]));
  const tip = batch.integrationTip === undefined ? {} : { integrationTip: batch.integrationTip };
  const reached = new Set<string>();
  const accepted = new Set<string>();
  const evidenceByTask = new Map<string, readonly DesignEvidenceV1[]>();
  const named = new Map<string, DesignChoiceV1[]>();
  const choosers = new Map<string, Set<string>>();
  for (const [reference, taskId] of version.tasks) {
    const settled = batch.accepted.has(taskId);
    if (!settled && !batch.unresolved.has(taskId)) continue;
    reached.add(reference);
    if (settled) accepted.add(reference);
    step.advance(reference, settledFacts([reference], reached, () => (settled ? 'settled' : 'unresolved')));
    const claim = batch.claims.get(taskId);
    const verification = batch.verification.get(taskId);
    if (claim === undefined && verification === undefined) continue;
    const evidence = evidenceOf(claim);
    const choices = choicesOf(claim, id => decisionRefs.get(id));
    evidenceByTask.set(reference, evidence);
    for (const choice of settled ? choices : []) {
      if (!('decision' in choice)) continue;
      named.set(choice.decision, [...(named.get(choice.decision) ?? []), choice]);
      choosers.set(choice.decision, new Set([...(choosers.get(choice.decision) ?? []), reference]));
    }
    step.addResult({ kind: 'task', reference, batchId: batch.batchId, status: claim?.status ?? 'completed', evidence,
      verification: verification === undefined ? [] : [...verification], ...tip, choices });
  }
  const implementers = new Map<string, string[]>();
  for (const link of current.links) {
    if (link.kind === 'implements' && version.tasks.has(link.from)) implementers.set(link.to, [...(implementers.get(link.to) ?? []), link.from]);
  }
  for (const requirement of version.requirements) {
    const tasks = implementers.get(requirement) ?? [];
    const facts = settledFacts(tasks, reached, task => step.ownStateOf(task));
    step.advance(requirement, facts);
    if (admitsUnitState(SETTLED_STATE, trigger.type, facts)) {
      step.addResult({ kind: 'requirement', reference: requirement, batchId: batch.batchId,
        evidence: distinct(tasks.flatMap(task => evidenceByTask.get(task) ?? [])), ...tip });
    }
  }
  for (const decision of version.decisions) {
    const targets = current.links.filter(link => link.kind === 'appliesTo' && link.from === decision.reference).map(link => link.to);
    const tasks = [...new Set(targets.flatMap(target => (version.tasks.has(target) ? [target] : implementers.get(target) ?? [])))];
    const choices = distinct(named.get(decision.reference) ?? []);
    step.advance(decision.reference, settledFacts(tasks, reached, task => step.ownStateOf(task), choosers.get(decision.reference)));
    if (!tasks.some(task => accepted.has(task)) && choices.length === 0) continue;
    step.addResult(decision.delegated && choices.length > 0
      ? { kind: 'decision', reference: decision.reference, batchId: batch.batchId, level: 'chosen', choices }
      : { kind: 'decision', reference: decision.reference, batchId: batch.batchId, level: 'settled-under', ...(choices.length === 0 ? {} : { choices }) });
  }
  return { ...current, states: [...current.states, ...step.states], results: [...current.results, ...step.results],
    related: [...current.related, ...step.related] };
}

/**
 * The fold step of a settle commit. `bundle` is the parsed JSON of the settlement bundle and `prior` the ledger rows before the commit.
 * The step finds the settlement row and the related rows among the committed rows.
 * `elsewhereAt` gives the terminal state of a unit in another stream at the time `asOf` of the settlement row, or `undefined`.
 */
export function settledUnitFold(
  bundle: unknown, prior: readonly CommittedRow[], elsewhereAt: (reference: string, asOf: string) => string | undefined = () => undefined,
): DesignUnitFold {
  return (current, committed) => {
    const trigger = [...committed].reverse().find(row => row.type === SETTLED_TYPE);
    if (trigger === undefined) throw new Error('A design unit fold of a settlement needs the settlement row of its commit.');
    const batch = settledBatchOf(trigger.data, bundle);
    const related = committed.filter(row => isRelatedRow(row, batch.operationId));
    return foldSettledUnits(current, batch, trigger, related, proposedDeviationsOf([...prior, ...committed]),
      reference => elsewhereAt(reference, trigger.timestamp));
  };
}
