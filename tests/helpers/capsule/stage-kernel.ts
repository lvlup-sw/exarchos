import { pinStagePath } from '../../../src/workflow/stages/kernel.js';
import { stagePathFor, type BuiltInWorkflowType } from '../../../src/workflow/stages/template.js';

export function fixtureStageKernel(type: BuiltInWorkflowType = 'feature') {
  const track = type === 'debug' ? 'thorough' : type === 'refactor' ? 'overhaul' : undefined;
  const path = stagePathFor(type, track === undefined ? {} : { track });
  if (path === undefined) throw new Error(`Missing test stage path for '${type}'`);
  return pinStagePath(path);
}
