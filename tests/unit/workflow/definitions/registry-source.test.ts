/**
 * The stage table is the roster of the built-in workflows.
 * Each supported type has a path.
 * @oracle-sources: ../../../../src/workflow/stages/template.ts, the hand-authored workflow names and selection facts below
 */

import { describe, expect, it } from 'vitest';

import { STAGE_PATHS, stagePathFor } from '../../../../src/workflow/stages/template.js';

const BUILT_IN_WORKFLOW_TYPES = ['feature', 'debug', 'refactor', 'oneshot', 'discovery'] as const;

describe('the live registry reads the built-in definitions', () => {
  it('RegistrySource_TheRoster_IsTheStageTable', () => {
    expect([...new Set(STAGE_PATHS.map((path) => path.key.workflowType))]).toEqual([...BUILT_IN_WORKFLOW_TYPES]);
    const facts = {
      feature: {},
      debug: { track: 'thorough' },
      refactor: { track: 'overhaul' },
      oneshot: { synthesisPolicy: 'never' as const },
      discovery: {},
    };
    for (const type of BUILT_IN_WORKFLOW_TYPES) {
      expect(stagePathFor(type, facts[type])?.key.workflowType).toBe(type);
    }
  });
});
