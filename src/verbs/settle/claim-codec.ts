/**
 * The claim codec: the one normal form of a settlement claim, and each conversion of it.
 * `claimOfRequest` reads one request entry into the normal form.
 * `claimTraceOf` gives the stored trace of a claim, and `claimOfTrace` gives the claim of a stored trace.
 *
 * The request reader, the settlement bundle and the decision round convert a claim only here.
 * Thus a field that the normal form gains goes through each of them.
 * The stored schema is strict, so a field that it does not declare never reaches custody.
 *
 * A completed claim holds no status, and a claim that records no delegated choice holds no rationale.
 * A claim that an earlier build recorded thus keeps its bytes and its request digest.
 * The critic claim and the document claims of a batch have their own normal form, request reader and stored trace here.
 */

import { InvariantAuditReviewSchema } from '../../contract/capsule/invariant-policy.js';
import { z } from 'zod';
import { MAX_CRITIC_DIMENSIONS } from '../../contract/capsule/remit-capsule.js';

import {
  CLAIM_STATUSES,
  INCOMPLETE_CLAIM_STATUSES,
  type ClaimRationale,
  type SettlementClaim,
  type SettlementEvidence,
} from './adjudicate.js';
import type { CriticClaim } from './critic.js';
import type { DocumentClaim } from './document-stage.js';

export { MAX_CRITIC_DIMENSIONS };

/** The most characters that the reason of a submitted claim holds. The bound is on the request only. */
export const MAX_CLAIM_REASON_LENGTH = 280;

/** The most delegated choices that one submitted claim records. The bound is on the request only. */
export const MAX_RATIONALE_ENTRIES_PER_CLAIM = 4;

/** The most characters that the statement of one submitted rationale entry holds. The bound is on the request only. */
export const MAX_RATIONALE_STATEMENT_LENGTH = 280;

/**
 * The most characters that the delegated decision id of one submitted rationale entry holds. The bound is on the request only.
 * The capsule contract sets no maximum for the id. The ids that this build compiles are much shorter.
 */
export const MAX_DELEGATED_DECISION_ID_LENGTH = 256;

/** The most characters that the plan decision id of one submitted rationale entry holds. A plan decision id holds at most 256. */
export const MAX_PLAN_DECISION_ID_LENGTH = 256;

const EvidenceTraceSchema = z.object({ kind: z.string().min(1), ref: z.string().min(1) }).strict();

/**
 * One delegated choice as a bundle stores it, with the statement of the worker. The statement has no bound here.
 * `decision` is absent on an entry that names no plan decision, so an entry that an earlier build stored keeps its bytes.
 */
const RationaleTraceSchema = z
  .object({ delegatedDecision: z.string().min(1), statement: z.string().min(1), decision: z.string().min(1).optional() })
  .strict();

/**
 * One claim as a settlement bundle stores it, which is the normal form that the request digest hashes.
 * `fields` is a record of `unknown` because the capsule declares the result shape.
 * `status` and `reason` are absent on a completed claim. The reason has no bound here.
 * The request bounds it, and a stored batch must always decode.
 * `rationale` is absent on a claim that records no delegated choice, and it is never an empty list.
 */
export const ClaimTraceSchema = z
  .object({
    taskId: z.string().min(1),
    status: z.enum(INCOMPLETE_CLAIM_STATUSES).optional(),
    reason: z.string().min(1).optional(),
    fields: z.record(z.string(), z.unknown()),
    evidence: z.array(EvidenceTraceSchema),
    rationale: z.array(RationaleTraceSchema).min(1).optional(),
  })
  .strict();

type ClaimTrace = z.infer<typeof ClaimTraceSchema>;

/**
 * The stored trace of one claim. The strict schema parses the claim, so the trace holds each field of the claim.
 * It throws on a field that the schema does not declare, and never drops one.
 */
export function claimTraceOf(claim: SettlementClaim): ClaimTrace {
  return ClaimTraceSchema.parse(claim);
}

/** The claim of one stored trace. The trace is already in the normal form, so the function copies no field by name. */
export function claimOfTrace(trace: ClaimTrace): SettlementClaim {
  return trace;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** True when a text holds a character that is not white space. The design unit result refuses a text of white space only. */
function isNonBlank(text: string): boolean {
  return /\S/.test(text);
}

/**
 * The evidence list of one request entry, or the reason for the refusal. An absent list is an empty list.
 * The kind and the reference of an entry each hold a character that is not white space.
 */
function evidenceOfRequest(raw: unknown, at: string): SettlementEvidence[] | string {
  const entries = raw ?? [];
  if (!Array.isArray(entries)) return `${at} must be an array`;
  const evidence: SettlementEvidence[] = [];
  for (const [j, item] of entries.entries()) {
    if (!isRecord(item)) return `${at}[${j}] must be an object`;
    const kind = textOf(item, 'kind');
    const ref = textOf(item, 'ref');
    if (kind === undefined || ref === undefined) return `${at}[${j}] requires both kind and ref`;
    if (!isNonBlank(kind) || !isNonBlank(ref)) return `${at}[${j}].kind and ${at}[${j}].ref must each hold text that is not only white space`;
    evidence.push({ kind, ref });
  }
  return evidence;
}

/**
 * The rationale list of one request entry, or the reason for the refusal. An absent list is an empty list.
 * The list holds at most four entries. The statement of an entry holds at most 280 characters, and its decision id at most 256.
 * The optional plan decision id holds at most 256 characters. The normal form holds it only when the entry gives it.
 *
 * Each text of an entry holds a character that is not white space.
 */
function rationaleOfRequest(raw: unknown, at: string): ClaimRationale[] | string {
  const entries = raw ?? [];
  if (!Array.isArray(entries)) return `${at} must be an array of { delegatedDecision, statement }`;
  if (entries.length > MAX_RATIONALE_ENTRIES_PER_CLAIM) {
    return (
      `${at} holds ${entries.length} entries, and a claim records at most ` +
      `${MAX_RATIONALE_ENTRIES_PER_CLAIM} delegated choices`
    );
  }
  const rationale: ClaimRationale[] = [];
  for (const [j, item] of entries.entries()) {
    if (!isRecord(item)) return `${at}[${j}] must be an object`;
    const delegatedDecision = textOf(item, 'delegatedDecision');
    if (delegatedDecision === undefined || !isNonBlank(delegatedDecision)) {
      return `${at}[${j}].delegatedDecision is required: the id of a delegated decision of the capsule`;
    }
    if (delegatedDecision.length > MAX_DELEGATED_DECISION_ID_LENGTH) {
      return (
        `${at}[${j}].delegatedDecision holds ${delegatedDecision.length} characters, and the id of a ` +
        `delegated decision holds at most ${MAX_DELEGATED_DECISION_ID_LENGTH}`
      );
    }
    const statement = item.statement;
    if (
      typeof statement !== 'string' ||
      !isNonBlank(statement) ||
      statement.length > MAX_RATIONALE_STATEMENT_LENGTH
    ) {
      return `${at}[${j}].statement must be text of 1 to ${MAX_RATIONALE_STATEMENT_LENGTH} characters, not only white space`;
    }
    const decision = item.decision;
    if (decision === undefined) {
      rationale.push({ delegatedDecision, statement });
      continue;
    }
    if (typeof decision !== 'string' || !isNonBlank(decision) || decision.length > MAX_PLAN_DECISION_ID_LENGTH) {
      return `${at}[${j}].decision must be the id of a decision of the plan, of 1 to ${MAX_PLAN_DECISION_ID_LENGTH} characters`;
    }
    rationale.push({ delegatedDecision, statement, decision });
  }
  return rationale;
}

/**
 * Reads one entry of the request `claims` into the normal form, or returns the reason for the refusal.
 * `at` is the path of the entry. The status `completed` is the default, and the normal form does not hold it.
 * Thus a claim with that status and a claim with no status are one request.
 *
 * A claim with another status needs a reason, and it carries no field, no evidence and no rationale.
 * A completed claim carries no reason. A refusal here is invalid input, not a finding.
 * An empty rationale list records nothing, so the normal form does not hold it.
 */
export function claimOfRequest(entry: unknown, at: string): SettlementClaim | string {
  if (!isRecord(entry)) return `${at} must be an object`;
  const taskId = textOf(entry, 'taskId');
  if (taskId === undefined) return `${at}.taskId is required`;
  const fields = entry.fields ?? {};
  if (!isRecord(fields)) return `${at}.fields must be an object of returned result fields`;
  const evidence = evidenceOfRequest(entry.evidence, `${at}.evidence`);
  if (typeof evidence === 'string') return evidence;
  const rationale = rationaleOfRequest(entry.rationale, `${at}.rationale`);
  if (typeof rationale === 'string') return rationale;

  const status = CLAIM_STATUSES.find((name) => name === entry.status);
  if (entry.status !== undefined && status === undefined) {
    return `${at}.status must be one of ${CLAIM_STATUSES.map((name) => `'${name}'`).join(', ')}`;
  }
  const reason = entry.reason;
  if (
    reason !== undefined &&
    (typeof reason !== 'string' || reason.length === 0 || reason.length > MAX_CLAIM_REASON_LENGTH)
  ) {
    return `${at}.reason must be text of 1 to ${MAX_CLAIM_REASON_LENGTH} characters`;
  }
  if (status === undefined || status === 'completed') {
    if (reason !== undefined) {
      return (
        `${at}.reason is given only with the status 'failed', 'blocked' or 'skipped'. ` +
        'A completed claim returns its result in `fields`'
      );
    }
    return { taskId, fields, evidence, ...(rationale.length > 0 ? { rationale } : {}) };
  }
  if (reason === undefined) {
    return `${at}.reason is required with the status '${status}': say why the task is not completed`;
  }
  if (Object.keys(fields).length > 0 || evidence.length > 0) {
    return (
      `${at} has the status '${status}', so it carries no fields and no evidence. ` +
      'Settlement verifies only a completed claim'
    );
  }
  if (rationale.length > 0) {
    return (
      `${at} has the status '${status}', so it carries no rationale. ` +
      'A rationale records a delegated choice in a completed task'
    );
  }
  return { taskId, status, reason, fields, evidence };
}

/** The most plugin findings that one submitted critic claim carries. The bound is on the request only. */
export const MAX_CRITIC_PLUGIN_FINDINGS = 64;

/** The most findings of one severity that a submitted critic claim counts. The bound is on the request only. */
export const MAX_CRITIC_FINDING_COUNT = 100000;

/** A full Git object name: 40 hex digits for SHA-1, or 64 for SHA-256. */
const FULL_COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

/** A review dimension name: a bounded name of letters, digits, dot, underscore, colon or hyphen. */
const DIMENSION_NAME = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/**
 * The critic claim as a settlement bundle stores it, which is the normal form that the request digest hashes.
 * An absent optional field stays absent, so two spellings of one claim are one request.
 */
export const CriticClaimTraceSchema = z
  .object({
    stageId: z.string().min(1),
    reviewedTip: z.string().regex(FULL_COMMIT),
    high: z.number().int().nonnegative(),
    medium: z.number().int().nonnegative(),
    low: z.number().int().nonnegative(),
    blockedReason: z.string().min(1).optional(),
    dimensionResults: z.record(z.string(), z.object({ passed: z.boolean(), findingCount: z.number().int().nonnegative() }).strict()).optional(),
    invariantAudit: InvariantAuditReviewSchema.optional(),
    pluginFindings: z.array(z.record(z.string(), z.unknown())).min(1).optional(),
  })
  .strict();

/** The stored trace of a critic claim. The strict schema parses the claim, so the trace holds each field of the claim. */
export function criticTraceOf(claim: CriticClaim): z.infer<typeof CriticClaimTraceSchema> {
  return CriticClaimTraceSchema.parse(claim);
}

/** A count of one severity, or the error text. */
function countOf(raw: Record<string, unknown>, key: 'high' | 'medium' | 'low', at: string): number | string {
  const value = raw[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_CRITIC_FINDING_COUNT) {
    return `${at}.${key} must be an integer from 0 to ${MAX_CRITIC_FINDING_COUNT}`;
  }
  return value;
}

/** The dimension results of a critic request, or the error text. An empty record is absent. */
function dimensionsOfRequest(raw: unknown, at: string): Record<string, { passed: boolean; findingCount: number }> | undefined | string {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) return `${at} must be an object of review dimensions`;
  const entries = Object.entries(raw);
  if (entries.length > MAX_CRITIC_DIMENSIONS) return `${at} names at most ${MAX_CRITIC_DIMENSIONS} dimensions`;
  const results: Record<string, { passed: boolean; findingCount: number }> = {};
  for (const [name, value] of entries) {
    if (!DIMENSION_NAME.test(name)) return `${at} has a dimension name that is not a bounded name: ${JSON.stringify(name)}`;
    if (!isRecord(value) || typeof value.passed !== 'boolean' || typeof value.findingCount !== 'number'
      || !Number.isInteger(value.findingCount) || value.findingCount < 0 || Object.keys(value).some(key => key !== 'passed' && key !== 'findingCount')) {
      return `${at}.${name} must be { passed: boolean, findingCount: integer }`;
    }
    results[name] = { passed: value.passed, findingCount: value.findingCount };
  }
  return entries.length === 0 ? undefined : results;
}

/**
 * Reads the critic claim of a settle request into the normal form, or gives the error text.
 * The claim names the critic stage, the integration tip that the critic reviewed, and the counts of its HIGH, MEDIUM and LOW findings.
 * A blocked reason, the dimension results and the plugin findings are optional.
 */
export function criticClaimOfRequest(raw: unknown, at = 'critic'): CriticClaim | string {
  if (!isRecord(raw)) return `${at} must be an object`;
  const allowed = new Set(['stageId', 'reviewedTip', 'high', 'medium', 'low', 'blockedReason', 'dimensionResults', 'invariantAudit', 'pluginFindings']);
  const unknown = Object.keys(raw).filter(key => !allowed.has(key));
  if (unknown.length > 0) return `${at} has fields that a critic claim does not declare: ${unknown.join(', ')}`;
  const stageId = textOf(raw, 'stageId');
  if (stageId === undefined || stageId.length > 256) return `${at}.stageId is required: the id of the critic stage`;
  const reviewedTip = raw.reviewedTip;
  if (typeof reviewedTip !== 'string' || !FULL_COMMIT.test(reviewedTip)) {
    return `${at}.reviewedTip must be the full commit of the integration tip that the critic reviewed`;
  }
  const high = countOf(raw, 'high', at);
  if (typeof high === 'string') return high;
  const medium = countOf(raw, 'medium', at);
  if (typeof medium === 'string') return medium;
  const low = countOf(raw, 'low', at);
  if (typeof low === 'string') return low;
  const blockedReason = raw.blockedReason;
  if (blockedReason !== undefined
    && (typeof blockedReason !== 'string' || blockedReason.length === 0 || blockedReason.length > MAX_CLAIM_REASON_LENGTH)) {
    return `${at}.blockedReason must be text of 1 to ${MAX_CLAIM_REASON_LENGTH} characters`;
  }
  const dimensionResults = dimensionsOfRequest(raw.dimensionResults, `${at}.dimensionResults`);
  if (typeof dimensionResults === 'string') return dimensionResults;
  const audit = InvariantAuditReviewSchema.optional().safeParse(raw.invariantAudit);
  if (!audit.success) return `${at}.invariantAudit does not name bounded policy review results and an approval digest`;
  const plugin = raw.pluginFindings;
  if (plugin !== undefined && (!Array.isArray(plugin) || plugin.length > MAX_CRITIC_PLUGIN_FINDINGS || !plugin.every(isRecord))) {
    return `${at}.pluginFindings must be a list of at most ${MAX_CRITIC_PLUGIN_FINDINGS} finding objects`;
  }
  const pluginFindings: Record<string, unknown>[] = Array.isArray(plugin) ? plugin.filter(isRecord) : [];
  return {
    stageId, reviewedTip, high, medium, low,
    ...(blockedReason === undefined ? {} : { blockedReason }),
    ...(dimensionResults === undefined ? {} : { dimensionResults }),
    ...(audit.data === undefined ? {} : { invariantAudit: audit.data }),
    ...(pluginFindings.length > 0 ? { pluginFindings } : {}),
  };
}

/** The critic claim of one stored trace. An absent optional field stays absent. */
export function criticOfTrace(trace: z.infer<typeof CriticClaimTraceSchema>): CriticClaim {
  const { stageId, reviewedTip, high, medium, low, blockedReason, dimensionResults, invariantAudit, pluginFindings } = trace;
  return {
    stageId, reviewedTip, high, medium, low,
    ...(blockedReason === undefined ? {} : { blockedReason }),
    ...(dimensionResults === undefined ? {} : { dimensionResults }),
    ...(invariantAudit === undefined ? {} : { invariantAudit }),
    ...(pluginFindings === undefined ? {} : { pluginFindings }),
  };
}

/** The most document claims that one submitted batch carries. The bound is on the request only. */
export const MAX_DOCUMENT_CLAIMS = 16;

/** The most paths that one submitted document claim lists. The bound is on the request only. */
export const MAX_DOCUMENT_PATHS = 64;

/**
 * A produced document path: a relative POSIX path of at most 512 UTF-8 bytes, with no `..` segment, no backslash and no NUL.
 * A path outside the checkout tree cannot be in the tree of a commit.
 */
function isDocumentPath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 512
    && !value.startsWith('/') && !/^[A-Za-z]:/.test(value) && !value.includes('\\') && !value.includes('\0')
    && value.split('/').every((part) => part !== '..' && part !== '' && part !== '.');
}

/** One document claim as a settlement bundle stores it, which is the normal form that the request digest hashes. */
export const DocumentClaimTraceSchema = z
  .object({
    stageId: z.string().min(1),
    head: z.string().regex(FULL_COMMIT),
    paths: z.array(z.string().min(1)).min(1),
  })
  .strict();

/** The stored traces of the document claims, in claim order. */
export function documentTracesOf(claims: readonly DocumentClaim[]): z.infer<typeof DocumentClaimTraceSchema>[] {
  return claims.map((claim) => DocumentClaimTraceSchema.parse(claim));
}

/** The document claims of stored traces, in claim order. */
export function documentsOfTraces(traces: readonly z.infer<typeof DocumentClaimTraceSchema>[]): DocumentClaim[] {
  return traces.map(({ stageId, head, paths }) => ({ stageId, head, paths: [...paths] }));
}

/**
 * Reads the document claims of a settle request into the normal form, or gives the error text.
 * Each claim names a document stage, the full commit of the claimed head and one to 64 produced paths, each once.
 * An empty list is absent, so a batch with no document claim keeps the request digest of an earlier build.
 */
export function documentClaimsOfRequest(raw: unknown, at = 'documents'): DocumentClaim[] | undefined | string {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return `${at} must be a list of document claims`;
  if (raw.length > MAX_DOCUMENT_CLAIMS) return `${at} holds at most ${MAX_DOCUMENT_CLAIMS} document claims`;
  const claims: DocumentClaim[] = [];
  for (const [index, entry] of raw.entries()) {
    const where = `${at}[${index}]`;
    if (!isRecord(entry)) return `${where} must be an object`;
    const unknown = Object.keys(entry).filter((key) => key !== 'stageId' && key !== 'head' && key !== 'paths');
    if (unknown.length > 0) return `${where} has fields that a document claim does not declare: ${unknown.join(', ')}`;
    const stageId = textOf(entry, 'stageId');
    if (stageId === undefined || stageId.length > 256) return `${where}.stageId is required: the id of the document stage`;
    const head = entry.head;
    if (typeof head !== 'string' || !FULL_COMMIT.test(head)) return `${where}.head must be the full commit that holds the documents`;
    const paths = entry.paths;
    if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_DOCUMENT_PATHS || !paths.every(isDocumentPath)) {
      return `${where}.paths must list 1 to ${MAX_DOCUMENT_PATHS} relative file paths inside the checkout`;
    }
    if (new Set(paths).size !== paths.length) return `${where}.paths lists a path more than once`;
    claims.push({ stageId, head, paths: [...paths] });
  }
  return claims.length === 0 ? undefined : claims;
}
