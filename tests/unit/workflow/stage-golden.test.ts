/**
 * Stage golden for the nine built-in workflow stage paths.
 *
 * Records the stage sequence, done rule and rework bounds of each `(workflowType, track, synthesisPolicy)` row
 * from the built-in definitions. The stage template table must reproduce this golden without drift.
 *
 * @oracle-sources: ../../../src/workflow/definitions/step-locator.ts, ./__fixtures__/stage-golden.json
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_WORKFLOW_TYPES,
  builtInDefinition,
  type BuiltInWorkflowType,
} from '../../../src/workflow/definitions/built-in.js';
import type { RemitDefinition } from '../../../src/workflow/definitions/extension.js';
import {
  locateWorkflowStages,
  type LocatedStage,
} from '../../../src/workflow/definitions/step-locator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GOLDEN_PATH = path.join(__dirname, '__fixtures__', 'stage-golden.json');

interface StagePathKey {
  readonly workflowType: BuiltInWorkflowType;
  readonly track: string | null;
  readonly synthesisPolicy: 'always' | 'never' | null;
}

interface ReworkSpec {
  readonly to: string;
  readonly max: number;
}

interface GoldenStage {
  readonly kind: LocatedStage['kind'];
  readonly stepId: string;
  readonly fact?: LocatedStage['fact'];
  readonly doneRule: string;
  readonly rework?: ReworkSpec;
}

interface GoldenRow {
  readonly key: StagePathKey;
  readonly entryStepId: string;
  readonly terminalStepId: string;
  readonly stages: readonly GoldenStage[];
}

interface PathProbe {
  readonly key: StagePathKey;
  readonly entryStepId: string;
  readonly planFacts: Readonly<Record<string, string | boolean>>;
}

const NINE_PATH_PROBES: readonly PathProbe[] = [
  {
    key: { workflowType: 'feature', track: null, synthesisPolicy: null },
    entryStepId: 'delegate',
    planFacts: {},
  },
  {
    key: { workflowType: 'debug', track: 'thorough', synthesisPolicy: null },
    entryStepId: 'debug-implement',
    planFacts: { track: 'thorough' },
  },
  {
    key: { workflowType: 'debug', track: 'hotfix', synthesisPolicy: 'never' },
    entryStepId: 'hotfix-implement',
    planFacts: { track: 'hotfix', 'synthesis.requested': false },
  },
  {
    key: { workflowType: 'debug', track: 'hotfix', synthesisPolicy: 'always' },
    entryStepId: 'hotfix-implement',
    planFacts: { track: 'hotfix', 'synthesis.requested': true },
  },
  {
    key: { workflowType: 'refactor', track: 'polish', synthesisPolicy: null },
    entryStepId: 'polish-implement',
    planFacts: { track: 'polish' },
  },
  {
    key: { workflowType: 'refactor', track: 'overhaul', synthesisPolicy: null },
    entryStepId: 'overhaul-delegate',
    planFacts: { track: 'overhaul' },
  },
  {
    key: { workflowType: 'oneshot', track: null, synthesisPolicy: 'never' },
    entryStepId: 'implementing',
    planFacts: { 'oneshot.synthesisPolicy': 'never' },
  },
  {
    key: { workflowType: 'oneshot', track: null, synthesisPolicy: 'always' },
    entryStepId: 'implementing',
    planFacts: { 'oneshot.synthesisPolicy': 'always' },
  },
  {
    key: { workflowType: 'discovery', track: null, synthesisPolicy: null },
    entryStepId: 'gathering',
    planFacts: {},
  },
];

/** Canonical done rule expression for one stage kind and optional document fact. */
function doneRuleOfStage(stage: LocatedStage): string {
  switch (stage.kind) {
    case 'task-batch':
      return 'tasks.count >= 1 && tasks.allComplete == true';
    case 'single-agent':
      return 'implementation.complete == true';
    case 'verify':
      return 'validation.testsPass == true';
    case 'critic':
      return 'reviews.allPassed == true';
    case 'boundary':
      return 'synthesis.boundaryReached == true';
    case 'document':
      if (stage.fact === 'validation.docsUpdated') return 'validation.docsUpdated == true';
      if (stage.fact === 'artifacts.sources') return 'artifacts.sources.count >= 1';
      return 'artifacts.report != null';
  }
}

/** Extracts `synthesis.retryCount < max` from a route AST node when present, and checks optional track filter. */
function retryBoundFromRoute(
  node: unknown,
  track: string | null,
): number | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const record = node as Record<string, unknown>;
  if (record.kind === 'counterCompare' && record.field === 'synthesis.retryCount' && record.op === 'lt' && typeof record.value === 'number') {
    return record.value;
  }
  if (record.kind === 'all' && Array.isArray(record.operands)) {
    const trackClause = record.operands.find(
      (op): op is Record<string, unknown> =>
        typeof op === 'object' && op !== null && (op as Record<string, unknown>).kind === 'factEquals' && (op as Record<string, unknown>).field === 'track',
    );
    if (trackClause !== undefined && trackClause.value !== track) return undefined;
    for (const operand of record.operands) {
      const found = retryBoundFromRoute(operand, track);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** Extracts the rework target and maximum count for a stage step along a stage path. */
function reworkOfStage(
  definition: RemitDefinition,
  stepId: string,
  stageStepIds: ReadonlySet<string>,
  track: string | null,
): ReworkSpec | undefined {
  const { edges, groups } = definition.remit;
  for (const transition of definition.transitions) {
    if (transition.fromStepId !== stepId || !stageStepIds.has(transition.toStepId)) continue;
    const edge = edges[transition.transitionId];
    if (edge === undefined) continue;
    if (edge.isFixCycle === true) {
      const group = groups.find((candidate) => candidate.members.includes(stepId));
      if (group?.maxFixCycles !== undefined) {
        return { to: transition.toStepId, max: group.maxFixCycles };
      }
    }
    const retryMax = retryBoundFromRoute(edge.route, track);
    if (retryMax !== undefined) {
      return { to: transition.toStepId, max: retryMax };
    }
  }
  return undefined;
}

/** Extracts all nine stage rows from the live built-in workflow definitions. */
function extractGoldenRows(): readonly GoldenRow[] {
  return NINE_PATH_PROBES.map((probe) => {
    const definition = builtInDefinition(probe.key.workflowType);
    const located = locateWorkflowStages(definition, probe.entryStepId, probe.planFacts, 1);
    if (!located.ok) {
      throw new Error(`Stage locator failed for ${probe.key.workflowType}: ${located.message}`);
    }
    const stageIds = new Set(located.stages.map((s) => s.stepId));
    const stages: GoldenStage[] = located.stages.map((stage) => {
      const rework = reworkOfStage(definition, stage.stepId, stageIds, probe.key.track);
      return {
        kind: stage.kind,
        stepId: stage.stepId,
        ...(stage.fact === undefined ? {} : { fact: stage.fact }),
        doneRule: doneRuleOfStage(stage),
        ...(rework === undefined ? {} : { rework }),
      };
    });
    return {
      key: probe.key,
      entryStepId: probe.entryStepId,
      terminalStepId: 'completed',
      stages,
    };
  });
}

describe('stage golden', () => {
  /** Covers every built-in workflow type across the nine canonical stage paths. */
  it('StageGolden_NinePaths_CoverEveryBuiltInWorkflowType', () => {
    const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf8')) as readonly GoldenRow[];
    expect(golden).toHaveLength(9);
    expect(new Set(golden.map((row) => row.key.workflowType))).toEqual(
      new Set(BUILT_IN_WORKFLOW_TYPES),
    );
  });

  /** Reproduces the recorded stage sequence, done rule and rework bounds of all nine paths. */
  it('StageGolden_ExtractedRows_MatchRecordedGolden', () => {
    const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf8')) as readonly GoldenRow[];
    expect(extractGoldenRows()).toStrictEqual(golden);
  });
});
