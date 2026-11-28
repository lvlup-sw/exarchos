/**
 * Acceptance test for the phase contract loader.
 *
 * - `loadTopology()` parses `topology.yaml` into a frozen `Topology`.
 * - A phase without a `staleness` block makes the loader throw. `loader.dr7-removal.test.ts` covers the detail.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { loadTopology, __resetTopologyCacheForTesting } from '../../../../src/workflow/topology/loader.js';

interface CapturedEvent {
  streamId: string;
  type: string;
  data: unknown;
}

function writeTopologyFile(dir: string, body: string): string {
  const file = path.join(dir, 'topology.yaml');
  fs.writeFileSync(file, body, 'utf-8');
  return file;
}

describe('PhaseContract_LoaderAndScorer_HonorsTypedContractAndEmitsMissingEvent', () => {
  /** The loader keeps the declared staleness contract of each phase, with its signals and its `freshnessRequires` mode. */
  it('complete contracts: loader keeps each declared staleness contract', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phase-contract-acc-complete-'));
    const yaml = `
phases:
  design:
    staleness:
      expectedMaxDwellMinutes: 60
      freshnessRequires: all
      signals:
        - name: lastActivity
          thresholdMinutes: 60
        - name: phaseTransition
          thresholdMinutes: 60
  implement:
    staleness:
      expectedMaxDwellMinutes: 120
      freshnessRequires: any
      signals:
        - name: lastActivity
          thresholdMinutes: 120
        - name: branchActivity
          thresholdMinutes: 120
`;
    writeTopologyFile(tmp, yaml);
    __resetTopologyCacheForTesting();
    const topology = await loadTopology({ topologyPath: path.join(tmp, 'topology.yaml') });

    expect(topology.phases.design.staleness).toBeDefined();
    expect(topology.phases.implement.staleness).toBeDefined();

    expect(topology.phases.design.staleness?.freshnessRequires).toBe('all');
    expect(topology.phases.design.staleness?.signals.map((signal) => signal.name)).toEqual(['lastActivity', 'phaseTransition']);
    expect(topology.phases.implement.staleness?.freshnessRequires).toBe('any');
    expect(topology.phases.implement.staleness?.signals.map((signal) => signal.name)).toEqual(['lastActivity', 'branchActivity']);
  });

  /** The error names every phase without a `staleness` block. */
  it('partial contracts: loader THROWS (v2.11 hard-cut); no advisory-fallback path remains', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phase-contract-acc-partial-'));
    const yaml = `
phases:
  design:
    staleness:
      expectedMaxDwellMinutes: 60
      freshnessRequires: all
      signals:
        - name: lastActivity
          thresholdMinutes: 60
  implement: {}
  review: {}
`;
    writeTopologyFile(tmp, yaml);
    __resetTopologyCacheForTesting();

    await expect(
      loadTopology({ topologyPath: path.join(tmp, 'topology.yaml') }),
    ).rejects.toThrow(/implement[\s\S]*review|review[\s\S]*implement/);
  });
});
