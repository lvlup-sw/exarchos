/**
 * Stage golden for the nine built-in workflow stage paths.
 *
 * The stage template table reproduces the recorded sequence, done rule and rework bounds.
 * @oracle-sources: ./__fixtures__/stage-golden.json, the hand-authored evidence and counterexamples below
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { advanceStage } from '../../../src/workflow/stages/advance.js';
import type { FactValue } from '../../../src/workflow/stages/evaluate.js';
import { kernelOfPath } from '../../../src/workflow/stages/kernel.js';
import {
  BUILT_IN_WORKFLOW_TYPES,
  STAGE_PATHS,
  stagePathOf,
  type BuiltInWorkflowType,
  type StageTemplate,
} from '../../../src/workflow/stages/template.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GOLDEN_PATH = path.join(__dirname, '__fixtures__', 'stage-golden.json');

interface StagePathKey {
  readonly workflowType: BuiltInWorkflowType;
  readonly track: string | null;
  readonly synthesisPolicy: 'always' | 'never' | null;
}

interface GoldenStage {
  readonly kind: StageTemplate['kind'];
  readonly stepId: string;
  readonly fact?: StageTemplate['fact'];
  readonly doneRule: string;
  readonly rework?: { readonly to: string; readonly max: number };
}

interface GoldenRow {
  readonly key: StagePathKey;
  readonly entryStepId: string;
  readonly terminalStepId: string;
  readonly stages: readonly GoldenStage[];
}

const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf8')) as readonly GoldenRow[];

type Facts = Readonly<Record<string, FactValue>>;

/** Satisfying evidence and counterexamples for each rule in the recorded contract. */
const witnesses: Readonly<Record<string, { readonly complete: Facts; readonly incomplete: readonly Facts[] }>> = {
  'tasks.count >= 1 && tasks.allComplete == true': {
    complete: { 'tasks.count': 1, 'tasks.allComplete': true },
    incomplete: [{ 'tasks.count': 0, 'tasks.allComplete': true }, { 'tasks.count': 1, 'tasks.allComplete': false }],
  },
  'implementation.complete == true': {
    complete: { 'implementation.complete': true },
    incomplete: [{ 'implementation.complete': false }],
  },
  'validation.testsPass == true': {
    complete: { 'validation.testsPass': true },
    incomplete: [{ 'validation.testsPass': false }],
  },
  'reviews.allPassed == true': {
    complete: { 'reviews.allPassed': true },
    incomplete: [{ 'reviews.allPassed': false }],
  },
  'validation.docsUpdated == true': {
    complete: { 'validation.docsUpdated': true },
    incomplete: [{ 'validation.docsUpdated': false }],
  },
  'synthesis.boundaryReached == true': {
    complete: { 'synthesis.boundaryReached': true },
    incomplete: [{ 'synthesis.boundaryReached': false }],
  },
  'artifacts.sources.count >= 1': {
    complete: { 'artifacts.sources.count': 1 },
    incomplete: [{ 'artifacts.sources.count': 0 }],
  },
  'artifacts.report != null': {
    complete: { 'artifacts.report': 'report.md' },
    incomplete: [{ 'artifacts.report': null }],
  },
};

/** The golden shape of one template row. */
function rowOf(pathRow: (typeof STAGE_PATHS)[number]): GoldenRow {
  return {
    key: pathRow.key,
    entryStepId: pathRow.entryStepId,
    terminalStepId: pathRow.terminalStepId,
    stages: pathRow.stages.map((stage) => ({
      kind: stage.kind,
      stepId: stage.stepId,
      ...(stage.fact === undefined ? {} : { fact: stage.fact }),
      doneRule: stage.completion.expression,
      ...(stage.rework === undefined ? {} : { rework: stage.rework }),
    })),
  };
}

describe('stage golden', () => {
  /** Covers every built-in workflow type across the nine canonical stage paths. */
  it('StageGolden_NinePaths_CoverEveryBuiltInWorkflowType', () => {
    expect(golden).toHaveLength(9);
    expect(new Set(golden.map((row) => row.key.workflowType))).toEqual(new Set(BUILT_IN_WORKFLOW_TYPES));
  });

  /** Reproduces the recorded stage sequence, done rule and rework bounds of all nine paths. */
  it('StageGolden_ExtractedRows_MatchRecordedGolden', () => {
    expect(STAGE_PATHS.map(rowOf)).toStrictEqual(golden);
  });

  it.each(golden)('StageGolden_RulesGovernProgression ($key.workflowType/$key.track/$key.synthesisPolicy)', (row) => {
    const path = stagePathOf(row.key);
    if (path === undefined) throw new Error('No template for golden row');
    const kernel = kernelOfPath(path);
    let phase = row.entryStepId;
    for (const [index, stage] of row.stages.entries()) {
      expect(phase).toBe(stage.stepId);
      const facts = witnesses[stage.doneRule];
      if (facts === undefined) throw new Error(`No evidence for ${stage.doneRule}`);
      expect(kernel.steps.find(step => step.stepId === phase)).toMatchObject({
        completion: path.stages[index]?.completion,
      });
      for (const incomplete of [{}, ...facts.incomplete]) {
        expect(advanceStage(path, phase, incomplete, 0)).toEqual({ kind: 'stay', from: phase, reason: 'incomplete' });
      }
      if (stage.rework !== undefined) {
        const { to, max } = stage.rework;
        expect(kernel.transitions.find(transition => transition.fromStepId === phase && !transition.isDefault))
          .toMatchObject({ toStepId: to, rework: { to, max } });
        for (const count of [0, max - 1]) {
          expect(advanceStage(path, phase, facts.incomplete[0] ?? {}, count, true)).toMatchObject({
            kind: 'move', to, rework: true,
          });
        }
        expect(advanceStage(path, phase, facts.incomplete[0] ?? {}, max, true)).toMatchObject({
          kind: 'stay', reason: 'rework-exhausted',
        });
      } else {
        expect(advanceStage(path, phase, facts.incomplete[0] ?? {}, 0, true)).toMatchObject({
          kind: 'stay', reason: 'incomplete',
        });
      }
      const move = advanceStage(path, phase, facts.complete, 0);
      const expected = row.stages[index + 1]?.stepId ?? row.terminalStepId;
      expect(move).toMatchObject({ kind: 'move', from: phase, to: expected, rework: false });
      if (move.kind !== 'move') throw new Error(`Stage ${phase} did not advance`);
      phase = move.to;
    }
    expect(advanceStage(path, phase, {}, 0)).toEqual({ kind: 'stay', from: row.terminalStepId, reason: 'terminal' });
    expect(advanceStage(path, 'blocked', {}, 0, true)).toEqual({ kind: 'stay', from: 'blocked', reason: 'blocked' });
  });
});
