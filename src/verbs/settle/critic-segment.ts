/**
 * The critic segment of a compiler 9 settlement. Settle runs the leaves of the critic-stage runbook in order, at the tip that the integration gate observed.
 * The security scan is advisory. The invariant leaf evaluates the pinned check-mode trees on the diff from the capsule base to the tip.
 * The review verdict leaf applies the review verdict rule to the claim counts. The first failed stop leaf ends the segment.
 *
 * The segment appends no row. Its outcome goes into the judgement inputs, so the commit judges again with the same outcome.
 */

import { CRITIC_STAGE } from '../../runbooks/definitions.js';
import { conformanceOfDiff } from '../gates/check-invariant-conformance.js';
import { scanDiffContent } from '../gates/security-scan.js';
import { computeVerdict } from '../review/verdict-rule.js';
import type { CriticClaim } from './critic.js';

/** The name of one leaf of the critic-stage runbook. */
type CriticLeaf = (typeof CRITIC_STAGE)['steps'][number]['action'];

/** The outcome of one leaf: passed, failed, or an advisory leaf with findings. */
export interface CriticLeafResult {
  readonly leaf: CriticLeaf;
  readonly outcome: 'passed' | 'failed' | 'advisory';
  readonly message?: string;
}

/** The outcome of the critic segment at one tip. `failedLeaf` names the first stop leaf that failed. */
export interface CriticSegmentOutcome {
  readonly tip: string;
  readonly leaves: readonly CriticLeafResult[];
  readonly failedLeaf?: CriticLeaf;
  readonly message?: string;
}

/** The inputs of one critic segment run. A diff that settle did not read is `undefined`, and the invariant leaf fails closed. */
export interface CriticSegmentInput {
  readonly claim: CriticClaim;
  readonly tip: string;
  readonly diff: string | undefined;
  readonly checkout: string;
  readonly workflowType: string;
  readonly phase: string;
  readonly invariantIds: readonly string[];
}

/** The result of one leaf on the inputs. */
function runLeaf(leaf: CriticLeaf, input: CriticSegmentInput): Omit<CriticLeafResult, 'leaf'> {
  switch (leaf) {
    case 'check_security_scan': {
      const findings = input.diff === undefined ? [] : scanDiffContent(input.diff);
      return findings.length === 0 ? { outcome: 'passed' } : { outcome: 'advisory', message: `${findings.length} security finding(s) in the added lines` };
    }
    case 'check_invariant_conformance': {
      if (input.diff === undefined) return { outcome: 'failed', message: 'the diff from the capsule base to the tip is not observable' };
      const conformance = conformanceOfDiff({ repoRoot: input.checkout, workflowType: input.workflowType, phase: input.phase,
        diff: input.diff, invariantIds: new Set(input.invariantIds) });
      return conformance.verdict === 'APPROVED' ? { outcome: 'passed' }
        : { outcome: 'failed', message: `the pinned invariants give ${conformance.verdict} with ${conformance.high} HIGH finding(s)` };
    }
    case 'check_review_verdict': {
      const verdict = computeVerdict(input.claim);
      return verdict === 'APPROVED' ? { outcome: 'passed' } : { outcome: 'failed', message: `the critic claim gives ${verdict}` };
    }
  }
}

/** Runs the leaves of the critic-stage runbook in order. A failed leaf with `stop` ends the segment, and a failed leaf with `continue` is advisory. */
export function runCriticSegment(input: CriticSegmentInput): CriticSegmentOutcome {
  const leaves: CriticLeafResult[] = [];
  for (const step of CRITIC_STAGE.steps) {
    const result = runLeaf(step.action, input);
    const outcome = result.outcome === 'failed' && step.onFail === 'continue' ? 'advisory' : result.outcome;
    leaves.push({ leaf: step.action, outcome, ...(result.message === undefined ? {} : { message: result.message }) });
    if (outcome === 'failed') {
      return { tip: input.tip, leaves, failedLeaf: step.action, ...(result.message === undefined ? {} : { message: result.message }) };
    }
  }
  return { tip: input.tip, leaves };
}
