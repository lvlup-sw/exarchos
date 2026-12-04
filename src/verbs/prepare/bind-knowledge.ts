/**
 * Binds approved design rationale and the local guidance needed by each task.
 * Each approved and answered decision of the plan becomes a bound decision of each task that it reaches.
 * Each delegated point becomes a delegated choice of those tasks.
 */
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import type { WorkflowAuthorityV1 } from '@lvlup-sw/strategos-contracts';
import { appliesToIntersects } from '../../workflow/policy/project-catalog.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import { boundDecisionText, delegatedDecisionStatement, type DesignRecordSnapshot } from '../../workflow/design-record/schema.js';
import { checkTestgenRequest, uncoveredCheckLimits } from '../../workflow/design-record/decision-check.js';
import type { CatalogInvariant } from './bind-authority.js';
import type { DelegationBatch } from './partition-tasks.js';
import type { PreparedDecisionBinding, PrepareRefusal, UnboundDecision, UncoveredCheckLimit } from './types.js';

const MAX_RECORD_BYTES = 4096;
/** The most bound decisions of one task. Knowledge files and plan decisions share this list. */
const MAX_BOUND_DECISIONS = 16;
/** The most delegated choices of one task. Authority statements and delegated points share this list. */
const MAX_DELEGATED_CHOICES = 32;
const RECORD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Read a selected decision once. The canonical path must stay under the checkout's knowledge directory. */
async function readDecision(checkout: string, id: string) {
  if (!RECORD_ID.test(id)) throw new Error(`Invalid knowledge decision id '${id}'.`);
  const reference = `.remit/knowledge/${id}.md`;
  const root = await realpath(checkout);
  const expected = path.resolve(root, reference);
  const absolute = await realpath(expected);
  if (absolute !== expected) throw new Error(`Knowledge record '${reference}' must be a regular file in its checkout.`);
  const file = await open(absolute, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_RECORD_BYTES) throw new Error(`Knowledge record '${reference}' exceeds its file limits.`);
    const bytes = Buffer.alloc(MAX_RECORD_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > MAX_RECORD_BYTES) throw new Error(`Knowledge record '${reference}' exceeds its byte limit.`);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length));
    if (!text.trim()) throw new Error(`Knowledge record '${reference}' is empty.`);
    return { reference, digest: contentDigest(text), text };
  } finally {
    await file.close();
  }
}

type BoundBatch = { readonly ok: true; readonly batch: DelegationBatch; readonly decisions?: PreparedDecisionBinding }
  | { readonly ok: false; readonly refusal: PrepareRefusal };

type PlanDecision = NonNullable<DesignRecordSnapshot['decisions']>[number];
type PlanTask = DesignRecordSnapshot['tasks'][number];

/** A decision reaches a task that it names, and each task that implements a requirement that it names. */
function reaches(decision: PlanDecision, task: PlanTask): boolean {
  return decision.appliesTo.some(id => id === task.id || task.implements.includes(id));
}

/**
 * The bound text of an approved or answered decision. The plan check refuses a bound text over the limit.
 * This throw guards a snapshot that skipped the plan check.
 */
function decisionText(decision: PlanDecision): string {
  if (decision.status === 'answered' && decision.answer === undefined) throw new Error(`Decision '${decision.id}' has no answer.`);
  const text = boundDecisionText(decision);
  if (Buffer.byteLength(text, 'utf8') > MAX_RECORD_BYTES) throw new Error(`Decision '${decision.id}' exceeds ${MAX_RECORD_BYTES} bytes.`);
  return text;
}

/** The count of the plan decisions for each status. */
function decisionCounts(decisions: readonly PlanDecision[]): Omit<PreparedDecisionBinding, 'unbound'> {
  const count = (status: PlanDecision['status']) => decisions.filter(decision => decision.status === status).length;
  return { approved: count('approved'), answered: count('answered'), delegated: count('delegated') };
}

/** Each limit of a check domain that the approved table of its decision does not cover, in plan order. */
function uncoveredLimitsOf(decisions: readonly PlanDecision[]): UncoveredCheckLimit[] {
  return decisions.flatMap(decision => decision.check?.kind === 'testgen'
    ? uncoveredCheckLimits(decision.check).map(limit => ({ decisionId: decision.id, ...limit }))
    : []);
}

/** The binding of the plan decisions: the counts, the decisions that did not fit, and the limits that no case covers. */
function decisionBinding(decisions: readonly PlanDecision[], unbound: readonly UnboundDecision[]): PreparedDecisionBinding {
  const uncovered = uncoveredLimitsOf(decisions);
  return { ...decisionCounts(decisions), unbound, ...(uncovered.length === 0 ? {} : { uncovered }) };
}

/**
 * Resolve each reference from approved plan bytes, the effective invariant catalog and the pinned workflow definition.
 * `unitReference` gives the unit reference of a decision. An approved or answered decision with a `testgen` check
 * binds its testgen request to each task that it reaches. The `propertyRef` of the request is the unit reference.
 */
export async function bindTaskKnowledge(
  checkout: string,
  snapshot: DesignRecordSnapshot,
  batch: DelegationBatch,
  catalog: readonly CatalogInvariant[],
  authority?: WorkflowAuthorityV1,
  unitReference?: (decisionId: string) => string,
): Promise<BoundBatch> {
  const plan = new Map(snapshot.tasks.map(task => [task.id, task]));
  const definitions = new Map(snapshot.definitions.map(definition => [definition.id, definition]));
  const design = Buffer.from(snapshot.rawBytes).toString('utf8');
  const decisions = new Map<string, Awaited<ReturnType<typeof readDecision>>>();
  const tasks: DelegationBatch['tasks'][number][] = [];
  const unbound: UnboundDecision[] = [];
  for (const task of batch.tasks) {
    const context = task.taskContext;
    const source = plan.get(task.taskId);
    if (context === undefined || source === undefined) return { ok: false, refusal: {
      code: 'CAPSULE_UNSOUND', message: `Task '${task.taskId}' has no approved knowledge context.`,
    } };
    try {
      const files = [...context.files, ...context.testFiles];
      const invariantIds = new Set(context.knowledgeSlice.invariantIds);
      const selected = new Set<string>();
      const mustPreserve = [...(authority?.invariants ?? [])];
      for (const { id } of mustPreserve) if (id !== undefined) selected.add(id);
      for (const entry of catalog) {
        if (selected.has(entry.id) || (!invariantIds.has(entry.id) && entry.appliesTo !== undefined
            && !appliesToIntersects(entry.appliesTo, files))) continue;
        mustPreserve.push({ id: entry.id, statement: entry.summary });
        selected.add(entry.id);
      }
      for (const rule of source.policyChecks ?? []) {
        if (!selected.has(rule.id)) mustPreserve.push({ id: rule.id, statement: rule.summary });
        selected.add(rule.id);
      }
      const missing = [...invariantIds].find(id => !selected.has(id));
      if (missing !== undefined) throw new Error(`Invariant '${missing}' is not in the effective catalog.`);

      const rationale = source.implements.map(id => {
        const requirement = definitions.get(id);
        if (requirement === undefined) throw new Error(`Requirement '${id}' has no approved rationale.`);
        const { start, end } = requirement.bodySpan;
        const body = design.slice(start, end).trim();
        const statement = body.length === 0 ? requirement.title : `${requirement.title}\n${body}`;
        if (Buffer.byteLength(statement, 'utf8') > MAX_RECORD_BYTES) throw new Error(`Rationale for '${id}' exceeds ${MAX_RECORD_BYTES} bytes.`);
        return { id, statement };
      });
      const records: { reference: string; digest: string; text: string }[] = [];
      for (const id of context.knowledgeSlice.adrRefs) {
        const record = decisions.get(id) ?? await readDecision(checkout, id);
        decisions.set(id, record);
        records.push(record);
      }
      const delegatedChoices = [...(authority?.delegatedDecisions ?? [])];
      const checks: { decisionId: string; request: ReturnType<typeof checkTestgenRequest> }[] = [];
      for (const decision of snapshot.decisions ?? []) {
        if (!reaches(decision, source)) continue;
        if (decision.status === 'delegated') {
          if (delegatedChoices.length < MAX_DELEGATED_CHOICES) {
            delegatedChoices.push({ id: decision.id, statement: delegatedDecisionStatement(decision) });
          } else unbound.push({ taskId: task.taskId, decisionId: decision.id });
        } else if (decision.status === 'approved' || decision.status === 'answered') {
          const text = decisionText(decision);
          if (records.length < MAX_BOUND_DECISIONS) records.push({ reference: snapshot.reference, digest: contentDigest(text), text });
          else unbound.push({ taskId: task.taskId, decisionId: decision.id });
          if (decision.check?.kind === 'testgen' && unitReference !== undefined) {
            if (checks.length >= MAX_BOUND_DECISIONS) throw new Error(`Decision '${decision.id}' exceeds ${MAX_BOUND_DECISIONS} bound checks.`);
            checks.push({ decisionId: decision.id, request: checkTestgenRequest(unitReference(decision.id), decision.check) });
          }
        }
      }
      tasks.push({ ...task, taskContext: { ...context, boundKnowledge: {
        mustPreserve, rationale, decisions: records, assumptions: [...(authority?.assumptions ?? [])],
        delegatedChoices, escalationTriggers: [...(authority?.escalationBoundaries ?? [])],
        ...(checks.length === 0 ? {} : { checks }),
      } } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, refusal: { code: 'SCOPE_UNRESOLVED', message: `Cannot bind knowledge for task '${task.taskId}'. ${message}` } };
    }
  }
  return { ok: true, batch: { ...batch, tasks },
    ...(snapshot.decisions === undefined ? {} : { decisions: decisionBinding(snapshot.decisions, unbound) }) };
}
