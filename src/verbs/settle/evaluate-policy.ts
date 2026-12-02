/** Evaluate approved policy from capsule custody and observed Git input. */
import { evaluatePolicyTree } from '../../workflow/policy/check-evaluator.js';
import { MatchBudget } from '../../workflow/policy/check-pattern.js';
import { CheckNodeSchema, EvidenceCheckSchema } from '../../workflow/policy/invariant-schema.js';
import { appliesToIntersects } from '../../workflow/policy/project-catalog.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import type { CapsuleInvariantRule, InvariantEvidence } from '../../contract/capsule/invariant-policy.js';
import type { CapsuleScope, RemitCapsuleV1 } from '../../contract/capsule/remit-capsule.js';
import { createGitObserver } from '../../utils/git-observer.js';
import type { CriticClaim } from './critic.js';

type Evaluation = { failure?: string; evidence?: InvariantEvidence };
type RuleResult = InvariantEvidence['results'][number];

const MAX_INPUT_BYTES = 512 * 1024;
const MAX_PATHS = 4096;

function observedPaths(text: string): string[] {
  if (text.length === 0) return [];
  const fields = text.split('\0');
  if (fields.pop() !== '' || fields.length % 2 !== 0 || fields.length / 2 > MAX_PATHS) {
    throw new Error('The changed path list is malformed or exceeds its bound.');
  }
  const paths: string[] = [];
  for (let at = 0; at < fields.length; at += 2) {
    const status = fields[at];
    const file = fields[at + 1];
    if (status === undefined || !/^[AMDT]$/.test(status) || !file || /[\u0000-\u001f\uFFFD]/u.test(file)) {
      throw new Error('A changed path has an unsupported status or encoding.');
    }
    paths.push(file);
  }
  return [...paths].sort();
}

function unresolved(rule: CapsuleInvariantRule, detail: string): RuleResult {
  return { id: rule.id, outcome: 'unresolved', detail: detail.slice(0, 4096) };
}

/** Preserve all pinned rule IDs in settlements where the policy cannot run. */
export function unevaluatedPolicy(
  capsule: RemitCapsuleV1, detail: string, base?: string, tip?: string, paths: string[] = [],
): InvariantEvidence | undefined {
  const { invariantPolicy: policy, invariantPolicyApproval: policyDigest } = capsule.settlementContract;
  if (policy === undefined || policyDigest === undefined || policy.rules.length === 0) return undefined;
  return {
    policyDigest,
    ...(base === undefined ? {} : { base }),
    ...(tip === undefined ? {} : { tip }),
    paths,
    inputs: [],
    results: policy.rules.map(rule => unresolved(rule, detail)),
  };
}

export async function evaluatePinnedPolicy(input: {
  capsule: RemitCapsuleV1;
  claim: CriticClaim;
  localOperator: boolean;
  gitPath: string;
  scope: CapsuleScope;
  ref: string;
  base: string;
  tip: string;
  phase: string;
  integrationSuite?: { passed: boolean; digest: string };
}): Promise<Evaluation> {
  const { capsule, scope, ref, base, tip, phase, claim } = input;
  const { invariantPolicy: policy, invariantPolicyApproval: policyDigest } = capsule.settlementContract;
  if (policy === undefined || policyDigest === undefined || policy.rules.length === 0) return {};
  const failBeforeChecks = (failure: string, paths?: string[]): Evaluation => {
    const evidence = unevaluatedPolicy(capsule, failure, base, tip, paths);
    return { failure, ...(evidence === undefined ? {} : { evidence }) };
  };
  try {
    const observer = await createGitObserver(input.gitPath);
    const identity = { checkout: scope.checkout, repository: scope.repository, branch: ref };
    const names = await observer.nameStatus(identity, base, tip);
    if (names.kind !== 'observed') return failBeforeChecks(names.reason);
    const paths = observedPaths(names.value);
    const envelope = new Set(capsule.graph.tasks.flatMap(task => [...(task.taskContext?.files ?? []), ...(task.taskContext?.testFiles ?? [])]));
    if (policy.scoped && paths.some(file => !envelope.has(file))) {
      const outside = paths.filter(file => !envelope.has(file));
      return failBeforeChecks(`Changed paths exceed the approved policy scope: ${JSON.stringify(outside.slice(0, 8))}. Reconcile scope and prepare again.`, paths);
    }
    const evidence: InvariantEvidence = { policyDigest, base, tip, paths, inputs: [], results: [] };
    const grouped = new Map<string, InvariantEvidence['inputs'][number]>();
    const budget = new MatchBudget();
    const blocking: string[] = [];
    let size = 0;
    const audit = claim.invariantAudit;
    const auditDigest = audit === undefined ? undefined : contentDigest({ policyDigest, tip, results: audit.results });
    const audited = audit !== undefined && input.localOperator && auditDigest === audit.approvalDigest
      && new Set(audit.results.map(result => result.id)).size === audit.results.length;
    for (const rule of policy.rules) {
      let result: RuleResult;
      try {
        const check: unknown = rule.enforcement.mode === 'check' ? JSON.parse(rule.enforcement.tree) : undefined;
        const evidenceCheck = rule.source.kind === 'shipped' && EvidenceCheckSchema.safeParse(check).success;
        const matched = rule.paths.length === 0 ? paths : paths.filter(file => appliesToIntersects(rule.paths, [file]));
        if (evidenceCheck) {
          const suite = input.integrationSuite;
          result = suite === undefined ? unresolved(rule, 'The integration suite did not run at the reviewed tip.') : {
            id: rule.id, outcome: suite.passed ? 'passed' : 'failed',
            detail: `Integration suite evidence ${suite.digest}`,
          };
        } else if (matched.length === 0 && rule.source.kind !== 'design') {
          result = { id: rule.id, outcome: 'not_applicable' };
        } else {
          const key = JSON.stringify(matched);
          let recorded = grouped.get(key);
          if (recorded === undefined) {
            const diff = matched.length === 0
              ? { kind: 'observed' as const, value: '' }
              : await observer.policyDiff(identity, base, tip, matched);
            if (diff.kind !== 'observed') throw new Error(diff.reason);
            size += Buffer.byteLength(diff.value, 'utf8');
            if (size > MAX_INPUT_BYTES) throw new Error('The retained policy input exceeds 512 KiB.');
            recorded = { ids: [], diff: diff.value };
            evidence.inputs.push(recorded);
            grouped.set(key, recorded);
          }
          recorded.ids.push(rule.id);
          result = { id: rule.id, outcome: 'passed' };
          if (rule.enforcement.mode === 'audit') {
            const answer = audit?.results.find(candidate => candidate.id === rule.id);
            if (!audited || answer?.quote === undefined || answer.verdict === 'insufficient'
                || !/^[+ -]\s*\S/u.test(answer.quote) || /^(?:\+\+\+|---) /.test(answer.quote)
                || !recorded.diff.split('\n').some(line => line === answer.quote)) {
              throw new Error(auditDigest === undefined
                ? 'This rubric needs a local operator judgment with an exact line from the reviewed diff.'
                : `Review the rubric and exact cited line. Local operator approval digest: ${auditDigest}.`);
            }
            if (answer.verdict === 'violated') result.outcome = 'failed';
          } else {
            const findings = evaluatePolicyTree(CheckNodeSchema.parse(check), recorded.diff, phase, budget);
            if (findings === undefined) {
              result.outcome = 'not_applicable';
            } else if (findings.length !== 0) {
              result.outcome = 'failed';
              result.detail = findings[0]?.message?.slice(0, 4096);
            }
          }
        }
      } catch (error) {
        result = unresolved(rule, error instanceof Error ? error.message : String(error));
      }
      evidence.results.push(result);
      if (rule.effect === 'blocking' && (result.outcome === 'failed' || result.outcome === 'unresolved')) {
        blocking.push(`${rule.id} ${result.outcome}${result.detail === undefined ? '' : `: ${result.detail}`}`);
      }
    }
    return blocking.length > 0 ? { failure: blocking.join(' | ').slice(0, 8192), evidence } : { evidence };
  } catch (error) {
    return failBeforeChecks(error instanceof Error ? error.message : String(error));
  }
}
