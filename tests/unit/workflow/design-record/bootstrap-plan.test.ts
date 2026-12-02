/**
 * Bootstrap starts at the first stage of the selected path.
 * An unsound plan, a bad track and the on-request policy refuse before any row is returned.
 */

import { describe, expect, it } from 'vitest';
import { buildValidatedEvent } from '../../../../src/events/event-factory.js';
import { planBootstrapPrefix } from '../../../../src/workflow/design-record/bootstrap-plan.js';
import { workflowPatchOf } from '../../../../src/workflow/design-record/workflow-facts.js';
import type { DesignWorkflow } from '../../../../src/workflow/design-record/schema.js';
import { stagePathFor, type BuiltInWorkflowType } from '../../../../src/workflow/stages/template.js';
import { prefixInput, seed } from '../../../helpers/capsule/bootstrap-prefix.js';

/** A planner input whose start and patch select one stage path. */
function blockInput(type: BuiltInWorkflowType, workflow: DesignWorkflow) {
  const input = prefixInput(type);
  const [start, patch] = input.seed;
  const facts = workflowPatchOf(type, workflow);
  const fields = { ...(patch.data?.patch as Record<string, unknown>), ...facts };
  const withBlock = buildValidatedEvent(patch.streamId, 2, {
    type: 'state.patched',
    timestamp: patch.timestamp,
    data: { fields: Object.keys(fields), patch: fields },
  });
  const selected = stagePathFor(type, {
    ...(typeof facts.track === 'string' ? { track: facts.track } : {}),
    ...(workflow.synthesisPolicy === 'always' || workflow.synthesisPolicy === 'never'
      ? { synthesisPolicy: workflow.synthesisPolicy }
      : {}),
    synthesisRequested: facts['synthesis.requested'] === true,
  });
  const started = {
    ...start,
    data: { ...start.data, initialPhase: selected?.entryStepId ?? start.data?.initialPhase },
  };
  return { ...input, snapshot: { ...input.snapshot, workflow }, seed: [started, withBlock] as typeof input.seed };
}

describe('bootstrap stage entry', () => {
  /** Each built-in path starts at its first stage. */
  it.each<[string, BuiltInWorkflowType, DesignWorkflow, string]>([
    ['feature', 'feature', {}, 'delegate'],
    ['debug thorough', 'debug', { track: 'thorough', symptom: 'Lost line.', rcaPath: 'docs/rca.md', fixDesignPath: 'docs/fix.md' }, 'debug-implement'],
    ['debug hotfix', 'debug', { track: 'hotfix', symptom: 'Lost line.' }, 'hotfix-implement'],
    ['refactor polish', 'refactor', { track: 'polish', scopeAssessment: 'One module.' }, 'polish-implement'],
    ['oneshot', 'oneshot', { synthesisPolicy: 'never' }, 'implementing'],
    ['discovery', 'discovery', {}, 'gathering'],
  ])('Bootstrap_%s_StartsAtTheFirstStage', (_name, type, workflow, phase) => {
    const result = planBootstrapPrefix(blockInput(type, workflow));
    expect(result).toMatchObject({ ok: true, phase });
    if (result.ok) {
      expect(result.rows.map((row) => row.type)).toEqual(['workflow.started', 'state.patched', 'phase.entered']);
    }
  });

  /** A track that no path uses, and the policy on-request, refuse. */
  it('Bootstrap_UnknownTrackOrOnRequest_Refuses', () => {
    expect(planBootstrapPrefix(blockInput('debug', { track: 'polish' }))).toMatchObject({ ok: false, code: 'BOOTSTRAP_UNSUPPORTED' });
    expect(planBootstrapPrefix(blockInput('oneshot', { synthesisPolicy: 'on-request' }))).toMatchObject({
      ok: false,
      code: 'BOOTSTRAP_UNSUPPORTED',
    });
  });

  /** A patch that does not approve the record refuses. */
  it('Bootstrap_AnUnapprovedRecord_Refuses', () => {
    const input = prefixInput();
    const [start, patch] = input.seed;
    const fields = { ...(patch.data?.patch as Record<string, unknown>), 'planReview.approved': false };
    const unapproved = buildValidatedEvent(patch.streamId, 2, {
      type: 'state.patched',
      timestamp: patch.timestamp,
      data: { fields: Object.keys(fields), patch: fields },
    });
    expect(planBootstrapPrefix({ ...input, seed: [start, unapproved] })).toMatchObject({ ok: false, code: 'DESIGN_APPROVAL_MISMATCH' });
    expect(planBootstrapPrefix({ ...input, approvedDigest: '0'.repeat(64) })).toMatchObject({ ok: false, code: 'DESIGN_APPROVAL_MISMATCH' });
  });

  /** A skip that names a stage of the path refuses. */
  it('Bootstrap_SkipOfAStage_Refuses', () => {
    expect(planBootstrapPrefix({ ...prefixInput(), skipPhases: ['delegate'] })).toMatchObject({ ok: false, code: 'BOOTSTRAP_UNSUPPORTED' });
  });

  /** The seed helper still builds a start and a patch. */
  it('Bootstrap_Seed_HasStartAndPatch', () => {
    const [start, patch] = seed('feature', prefixInput().snapshot);
    expect(start.type).toBe('workflow.started');
    expect(patch.type).toBe('state.patched');
    expect(start.data?.initialPhase).toBe('delegate');
  });
});
