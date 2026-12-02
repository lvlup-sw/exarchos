/**
 * The kernel definition of one stage path.
 * Each stage step carries its completion guarantee. Forward transitions follow the index.
 * A rework transition returns to the stage that the bound names.
 */

import { WorkflowDefinitionV1Schema, type WorkflowDefinitionV1 } from '@lvlup-sw/strategos-contracts';

import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import { builtInWorkflowAuthority } from './authority.js';
import { STAGE_PATHS, phaseKindOfStage, type StagePath, type StageTemplate } from './template.js';

/** A pinned kernel and the digest that a capsule records. */
export interface PinnedStageKernel {
  readonly workflowType: string;
  readonly definition: WorkflowDefinitionV1;
  readonly definitionVersion: string;
}

/** The step type stored on a stage step. */
function stepTypeOf(stage: StageTemplate): string {
  return phaseKindOfStage(stage.kind);
}

/**
 * The kernel of one stage path. The name is `remit.<workflowType>`.
 * The entry step is the first stage. The terminal step is `completed`.
 * The authority is the built-in capsule authority.
 */
export function kernelOfPath(path: StagePath): WorkflowDefinitionV1 {
  const stages = path.stages;
  const steps = [
    ...stages.map((stage) => ({
      kind: 'skill' as const,
      stepId: stage.stepId,
      stepName: stage.stepId,
      isTerminal: false,
      stepType: stepTypeOf(stage),
      completion: stage.completion,
    })),
    { kind: 'skill' as const, stepId: 'completed', stepName: 'completed', isTerminal: true, stepType: 'final' },
    { kind: 'skill' as const, stepId: 'blocked', stepName: 'blocked', isTerminal: false, stepType: 'GATHER' },
  ];
  const transitions = stages.flatMap((stage, index) => {
    const next = stages[index + 1]?.stepId ?? path.terminalStepId;
    const forward = {
      transitionId: `${stage.stepId}-to-${next}`,
      fromStepId: stage.stepId,
      toStepId: next,
      isDefault: true,
    };
    const rework = stage.rework === undefined ? [] : [{
      transitionId: `${stage.stepId}-rework-${stage.rework.to}`,
      fromStepId: stage.stepId,
      toStepId: stage.rework.to,
      isDefault: false,
      rework: stage.rework,
    }];
    return [forward, ...rework];
  });
  const parsed = WorkflowDefinitionV1Schema.parse({
    schemaVersion: '1.0',
    name: `remit.${path.key.workflowType}`,
    entryStepId: path.entryStepId,
    terminalStepId: path.terminalStepId,
    steps,
    transitions,
    branchPoints: [],
    loops: [],
    forkPoints: [],
    failureHandlers: [],
    approvalPoints: [],
    authority: builtInWorkflowAuthority(),
  });
  return parsed;
}

/** Pins the kernel of one path. The digest covers the kernel only. */
export function pinStagePath(path: StagePath): PinnedStageKernel {
  const definition = kernelOfPath(path);
  return { workflowType: path.key.workflowType, definition, definitionVersion: contentDigest(definition) };
}

/** Resolve the immutable stage path that prepare pinned. */
export function stagePathForDefinitionVersion(workflowType: string, definitionVersion: string): StagePath | undefined {
  return STAGE_PATHS.find((path) =>
    path.key.workflowType === workflowType && pinStagePath(path).definitionVersion === definitionVersion);
}
