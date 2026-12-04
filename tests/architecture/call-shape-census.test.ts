/**
 * The call shape that the canonical skills prescribe for each workflow.
 *
 * The unit is the workflow: one model reads every skill that the path of a workflow passes through.
 * The cases assert the call counts of the live tree, so a skill edit that moves the shape fails here.
 *
 * The census counts workflow calls only. A read that changes no state is counted apart.
 * Each built-in workflow takes 2 workflow calls on its normal path (prepare, settle) and 3 for a correction.
 * The feature workflow takes 3 for a decision and 5 for a material revision.
 * The authoring skills hold no workflow call. They can read.
 */

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { measureLiveCallShape } from '../../tools/audit/core/call-shape/measure.js';
import { BUILT_IN_WORKFLOW_TYPES } from '../../src/workflow/stages/template.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

const AUTHORING_FILES = ['content/design/skills/ideate/SKILL.md', 'content/design/skills/plan/SKILL.md'];

const live = measureLiveCallShape(REPO_ROOT);

/** The workflow call count at N=1 of one path of one workflow. */
function countOf(workflow: string, exception?: string): number | undefined {
  const view = live.census.workflows.find((entry) => entry.id === workflow);
  if (exception === undefined) return view?.normal.counts.workflow.atUnit;
  return view?.exceptions.find((entry) => entry.id === exception)?.counts.workflow.atUnit;
}

describe('static call-shape census', () => {
  it('CallShapeCensus_LiveTree_BuildsWithoutRefusal', () => {
    expect(live.errors, 'the census refused the live tree').toEqual([]);
  });

  /** The census models each built-in workflow, and nothing else. */
  it('CallShapeCensus_Workflows_AreTheBuiltIns', () => {
    expect(live.census.workflows.map((workflow) => workflow.id).sort()).toEqual([...BUILT_IN_WORKFLOW_TYPES].sort());
    for (const workflow of live.census.workflows) {
      expect(workflow.boundary.line, `${workflow.id} boundary did not resolve`).not.toBeNull();
    }
  });

  /** The normal path of each built-in is the two calls of the plane: prepare, then settle. */
  it.each([...BUILT_IN_WORKFLOW_TYPES])('CallShapeCensus_NormalPath_IsPrepareThenSettle (%s)', (workflow) => {
    const view = live.census.workflows.find((entry) => entry.id === workflow);
    expect(view?.normal.counts.workflow).toEqual({ fixed: 2, perTask: 0, perPr: 0, formula: '2', atUnit: 2 });
    expect(view?.normal.calls.filter((call) => call.role === 'workflow').map((call) => call.call)).toEqual([
      'remit.prepare',
      'remit.settle',
    ]);
  });

  /** A correction is one more settle on the same capsule for each built-in. */
  it.each([...BUILT_IN_WORKFLOW_TYPES])('CallShapeCensus_Correction_IsThreeCalls (%s)', (workflow) => {
    expect(countOf(workflow, 'corrective-capsule')).toBe(3);
  });

  /** The decision round is one more settle, and the material revision is 5 calls: still drift against 3. */
  it('CallShapeCensus_FeatureDecisionAndMaterialPaths_AreThreeAndFive', () => {
    expect(countOf('feature', 'deviation-pending')).toBe(3);
    expect(countOf('feature', 'material-revision')).toBe(5);
    expect(countOf('feature', 'critic-blocked-retry')).toBe(3);
    expect(countOf('feature', 'critic-blocked-reprepare')).toBe(3);
    const feature = live.census.workflows.find((entry) => entry.id === 'feature');
    expect(feature?.conditional).toEqual(expect.arrayContaining([
      expect.objectContaining({ call: 'remit.read_prepared_capsule', per: 'perPage' }),
      expect.objectContaining({ call: 'remit.describe', role: 'read' }),
    ]));
    const debug = live.census.workflows.find((entry) => entry.id === 'debug');
    expect(debug?.tracks?.hotfix?.counts.native.atUnit).toBe(2);
    expect(debug?.tracks?.thorough?.counts.native.atUnit).toBe(3);
    expect(debug?.tracks?.thorough?.counts.workflow.atUnit).toBe(2);
  });

  /**
   * The plan reads the current design units one time before it asks.
   * The coordinator reads the context of each task before its dispatch. No read is in the workflow count.
   */
  it('CallShapeCensus_FeatureDesignReads_AreReadsOutsideTheWorkflowCount', () => {
    const feature = live.census.workflows.find((entry) => entry.id === 'feature');
    const reads = feature?.normal.calls.filter((call) => call.role === 'read');
    expect(reads?.map((call) => `${call.call}/${call.per}/${call.source}`)).toEqual([
      'remit.design/once/content/design/skills/plan/SKILL.md',
      'remit.design/perTask/content/delivery/skills/delegate/SKILL.md',
    ]);
    expect(feature?.normal.counts.read.formula).toBe('1 + 1*tasks');
    expect(feature?.normal.counts.workflow.atUnit).toBe(2);
  });

  it('CallShapeCensus_AuthorsHaveNoWorkflowSitesAndOtherSourcesHaveCalls', () => {
    const sources = Object.entries(live.census.sites);
    expect(sources.map(([file]) => file).sort()).toEqual([
      'content/delivery/skills/delegate/SKILL.md',
      'content/delivery/skills/oneshot/SKILL.md',
      'content/design/skills/discover/SKILL.md',
      'content/design/skills/ideate/SKILL.md',
      'content/design/skills/plan/SKILL.md',
      'content/remediation/skills/debug/SKILL.md',
      'content/remediation/skills/refactor/SKILL.md',
      'content/review/skills/review/SKILL.md',
      'content/synthesis/skills/synthesize/SKILL.md',
    ]);
    for (const [file, sites] of sources) {
      if (AUTHORING_FILES.includes(file)) {
        expect(sites.filter((site) => site.status !== 'harness' && site.role !== 'read')).toEqual([]);
      } else {
        expect(sites.length, `${file} yielded no call sites`).toBeGreaterThan(0);
      }
    }
  });
});
