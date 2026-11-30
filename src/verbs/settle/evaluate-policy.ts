/** Evaluate approved policy from capsule custody and observed Git input. */
import { evaluateTree } from '../../architecture/check-evaluator.js';
import { MatchBudget } from '../../architecture/check-pattern.js';
import { CheckNodeSchema } from '../../architecture/invariant-schema.js';
import { appliesToIntersects } from '../../architecture/project-catalog.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import type { CapsuleScope, ExarchosCapsuleV1 } from '../../contract/capsule/exarchos-capsule.js';
import type { InvariantEvidence } from '../../contract/capsule/invariant-policy.js';
import { createGitObserver } from '../../utils/git-observer.js';
import type { CriticClaim } from './critic.js';

type Evaluation = { failure?: string; evidence?: InvariantEvidence };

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

export async function evaluatePinnedPolicy(input: {
  capsule: ExarchosCapsuleV1;
  claim: CriticClaim;
  localOperator: boolean;
  gitPath: string;
  scope: CapsuleScope;
  ref: string;
  base: string;
  tip: string;
  phase: string;
}): Promise<Evaluation> {
  const { capsule, scope, ref, base, tip, phase, claim } = input;
  const { invariantPolicy: policy, invariantPolicyApproval: policyDigest } = capsule.settlementContract;
  if (policy === undefined || policyDigest === undefined) return {};
  try {
    const observer = await createGitObserver(input.gitPath);
    const identity = { checkout: scope.checkout, repository: scope.repository, branch: ref };
    const names = await observer.nameStatus(identity, base, tip);
    if (names.kind !== 'observed') return { failure: names.reason };
    const paths = observedPaths(names.value);
    const envelope = new Set(capsule.graph.tasks.flatMap(task => [...(task.taskContext?.files ?? []), ...(task.taskContext?.testFiles ?? [])]));
    if (policy.scoped && paths.some(file => !envelope.has(file))) {
      const outside = paths.filter(file => !envelope.has(file));
      return { failure: `Changed paths exceed the approved policy scope: ${JSON.stringify(outside.slice(0, 8))}. Reconcile scope and prepare again.` };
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
      const matched = rule.paths.length === 0 ? paths : paths.filter(file => appliesToIntersects(rule.paths, [file]));
      if (matched.length === 0 && rule.source.kind !== 'design') continue;
      if (rule.enforcement.mode === 'audit' && rule.effect === 'advisory') continue;
      const result: InvariantEvidence['results'][number] = { id: rule.id, outcome: 'passed' };
      try {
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
          const tree = CheckNodeSchema.parse(JSON.parse(rule.enforcement.tree));
          const findings = evaluateTree(tree, recorded.diff, phase, budget);
          if (findings.length !== 0) {
            result.outcome = 'failed';
            result.detail = findings[0]?.message?.slice(0, 4096);
          }
        }
      } catch (error) {
        result.outcome = 'unresolved';
        result.detail = (error instanceof Error ? error.message : String(error)).slice(0, 4096);
      }
      evidence.results.push(result);
      if (rule.effect === 'blocking' && result.outcome !== 'passed') {
        blocking.push(`${rule.id} ${result.outcome}${result.detail === undefined ? '' : `: ${result.detail}`}`);
      }
    }
    return blocking.length > 0 ? { failure: blocking.join(' | ').slice(0, 8192), evidence } : { evidence };
  } catch (error) {
    return { failure: error instanceof Error ? error.message : String(error) };
  }
}
