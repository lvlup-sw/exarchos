import { describe, it, expect } from 'vitest';
import { PARITY_CONTRACT, assertParity, type ParitySpec } from './parity-contract.js';

/**
 * The contract is the one declaration of the envelope fields that must match between the
 * packaged CLI input routes. The `parity-` tests under `tests/process` find an entry by
 * `action` and pass it to `assertParity`.
 */
describe('PARITY_CONTRACT', () => {
  /** The envelope holds the projection of one workflow under `data`, so each path has a `data.` prefix. */
  it('paritySpec_viewInspect_listsRequiredFields', () => {
    const spec = PARITY_CONTRACT.find((s) => s.action === 'view.inspect');
    expect(spec).toBeDefined();
    expect(spec!.fieldsRequiringEquality).toEqual(
      expect.arrayContaining(['data.featureId', 'data.state.phase', 'data.taskProgress']),
    );
  });

  /** A retry of `prepare` or `settle` returns the recorded receipt, so the whole receipt and its metadata must match. */
  it('paritySpec_orchestratePrepareAndSettle_listRequiredFields', () => {
    for (const action of ['orchestrate.prepare', 'orchestrate.settle']) {
      const spec = PARITY_CONTRACT.find((s) => s.action === action);
      expect(spec, action).toBeDefined();
      expect(spec!.fieldsRequiringEquality).toEqual(['success', 'data', '_meta']);
      expect(spec!.fieldsAllowedToDiffer).not.toContain('_eventHints');
    }
  });

  /** A refusal has no `data`, so the entry compares the error block. */
  it('paritySpec_orchestrateRefusal_listsRequiredFields', () => {
    const spec = PARITY_CONTRACT.find((s) => s.action === 'orchestrate.refusal');
    expect(spec).toBeDefined();
    expect(spec!.fieldsRequiringEquality).toEqual(expect.arrayContaining(['success', 'error']));
  });

  it('paritySpec_actionUniqueness_eachActionHasOneEntry', () => {
    const seen = new Set<string>();
    for (const spec of PARITY_CONTRACT) {
      expect(seen.has(spec.action)).toBe(false);
      seen.add(spec.action);
    }
  });
});

describe('assertParity', () => {
  const spec: ParitySpec = {
    action: 'test.action',
    fieldsRequiringEquality: ['phase', 'data.featureId'],
    fieldsAllowedToDiffer: ['_transport.requestId'],
  };

  it('assertParity_equalEnvelopes_passes', () => {
    const cli = { phase: 'plan', data: { featureId: 'x' }, _transport: { requestId: 'cli-1' } };
    const mcp = { phase: 'plan', data: { featureId: 'x' }, _transport: { requestId: 'mcp-1' } };
    expect(() => assertParity(cli, mcp, spec)).not.toThrow();
  });

  it('assertParity_diffInRequiredField_throws', () => {
    const cli = { phase: 'plan', data: { featureId: 'x' } };
    const mcp = { phase: 'review', data: { featureId: 'x' } };
    expect(() => assertParity(cli, mcp, spec)).toThrow(/phase/);
  });

  it('assertParity_diffInAllowedField_passes', () => {
    const cli = { phase: 'plan', data: { featureId: 'x' }, _transport: { requestId: 'A' } };
    const mcp = { phase: 'plan', data: { featureId: 'x' }, _transport: { requestId: 'B' } };
    expect(() => assertParity(cli, mcp, spec)).not.toThrow();
  });

  it('assertParity_missingRequiredField_throws', () => {
    const cli = { phase: 'plan' };
    const mcp = { phase: 'plan', data: { featureId: 'x' } };
    expect(() => assertParity(cli, mcp, spec)).toThrow(/data\.featureId/);
  });
});
