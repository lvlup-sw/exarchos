// Measures the prescribed call shape from the live tree.
//
// The census reads each skill that a workflow model names and the live registry.
// It writes no file. The tests assert the call counts of each workflow directly.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCallShapeCensus, type CallShapeCensus, type CensusInputs } from './census.js';
import type { RegistrySnapshot } from './extract.js';
import { CALL_SHAPE_MODEL } from './intent-models.js';
import { TOOL_REGISTRY } from '../../../../src/registry.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

/** The tool names, the action roster and the read-only actions of the live registry. */
function liveRegistry(): RegistrySnapshot {
  const tools = TOOL_REGISTRY.map((tool) => ({
    name: tool.name,
    hidden: tool.hidden === true,
    actions: tool.actions.map((action) => action.name),
    reads: tool.actions.filter((action) => action.annotations.readOnly).map((action) => action.name),
  }));
  return {
    counts: {
      tools: tools.length,
      visibleTools: tools.filter((tool) => !tool.hidden).length,
      actions: tools.reduce((count, tool) => count + tool.actions.length, 0),
    },
    tools,
  };
}

export function readLiveCallShapeInputs(root: string = REPO_ROOT): CensusInputs {
  const sourceTexts: Record<string, string> = {};
  for (const file of Object.values(CALL_SHAPE_MODEL.sources)) {
    sourceTexts[file] = readFileSync(path.join(root, file), 'utf8');
  }
  return { sourceTexts, registry: liveRegistry() };
}

export interface MeasuredCallShape {
  readonly census: CallShapeCensus;
  readonly errors: readonly string[];
}

export function measureLiveCallShape(root: string = REPO_ROOT): MeasuredCallShape {
  return buildCallShapeCensus(readLiveCallShapeInputs(root), CALL_SHAPE_MODEL);
}
