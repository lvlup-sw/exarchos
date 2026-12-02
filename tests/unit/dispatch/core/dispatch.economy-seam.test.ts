import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintDispatchEconomyBypass } from '../../../../tools/conformance/src/dispatch/dispatch.economy-seam.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DISPATCH_PATH = path.join(here, '../../../../src/dispatch/core/dispatch.ts');

describe('economy-seam no-bypass gate (INV-17 Axis-2)', () => {
  it('EconomySeam_RealDispatch_NoBypass', () => {
    expect(lintDispatchEconomyBypass(DISPATCH_PATH)).toEqual([]);
  });

  /** One dispatch branch returns the raw handler result and has no seam call. */
  it('EconomySeam_UnguardedBranch_Flagged', () => {
    const source = [
      'export async function dispatch() {',
      '  const coreHandler = resolveHandler(tool);',
      '  let result;',
      '  if (capsule) {',
      '    result = enforceResponseEconomy(await coreHandler(args), tool, action);',
      '  } else {',
      '    result = await coreHandler(args); // BYPASS: no enforceResponseEconomy',
      '  }',
      '  return result;',
      '}',
    ].join('\n');

    const findings = lintDispatchEconomyBypass(DISPATCH_PATH, source);

    expect(findings).toHaveLength(1);
    expect(findings[0].line).toBe(7);
    expect(findings[0].severity).toBe('HIGH');
    expect(findings[0].message).toContain('outside the response-economy seam');
  });

  /** A seam call on a nearby line is not proof. It does not cover a bare `coreHandler` call. */
  it('EconomySeam_ProximityNotProof_Flagged', () => {
    const source = [
      'export async function dispatch() {',
      '  const coreHandler = resolveHandler(tool);',
      '  const cached = enforceResponseEconomy(previousResult, tool, action);',
      '  return coreHandler(args);',
      '}',
    ].join('\n');

    const findings = lintDispatchEconomyBypass(DISPATCH_PATH, source);

    expect(findings).toHaveLength(1);
    expect(findings[0].line).toBe(4);
    expect(findings[0].message).toMatch(/proximity/i);
  });

  /** A guarded branch gives no finding. */
  it('EconomySeam_GuardedBranch_Clean', () => {
    const source = [
      'export async function dispatch() {',
      '  const coreHandler = resolveHandler(tool);',
      '  let result;',
      '  if (capsule) {',
      '    result = enforceResponseEconomy(await coreHandler(args), tool, action);',
      '  } else {',
      '    result = enforceResponseEconomy(await coreHandler(args), tool, action);',
      '  }',
      '  return result;',
      '}',
    ].join('\n');

    expect(lintDispatchEconomyBypass(DISPATCH_PATH, source)).toEqual([]);
  });

  /** A seam call that spans lines still encloses the `coreHandler` call. */
  it('EconomySeam_MultiLineWrappedCall_Clean', () => {
    const source = [
      'export async function dispatch() {',
      '  const coreHandler = resolveHandler(tool);',
      '  const result = enforceResponseEconomy(',
      '    await coreHandler(args),',
      '    tool,',
      '    action,',
      '  );',
      '  return result;',
      '}',
    ].join('\n');

    expect(lintDispatchEconomyBypass(DISPATCH_PATH, source)).toEqual([]);
  });

  /** A renamed `coreHandler` must give a finding. Zero matches must not pass. */
  it('EconomySeam_RenamedAnchor_Flagged', () => {
    const source = [
      'export async function dispatch() {',
      '  const handlerFn = resolveHandler(tool);',
      '  const result = enforceResponseEconomy(await handlerFn(args), tool, action);',
      '  return result;',
      '}',
    ].join('\n');

    const findings = lintDispatchEconomyBypass(DISPATCH_PATH, source);

    expect(
      findings.some((f) => f.message.includes('anchor may have been renamed')),
    ).toBe(true);
  });
});
