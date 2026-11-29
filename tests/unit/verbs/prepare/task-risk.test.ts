// Tests for the risk tier and the boundary flag that prepare freezes in the verification terms of each task.

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  deriveRiskTier,
  deriveBoundaryTouching,
  HIGH_RISK_GLOBS,
  LOW_RISK_GLOBS,
  BOUNDARY_GLOBS,
} from '../../../../src/verbs/prepare/task-risk.js';
import type { TaskInput } from '../../../../src/verbs/prepare/task-risk.js';

/**
 * A task is high risk when a file matches `HIGH_RISK_GLOBS` or the test layer is acceptance.
 * It is also high with 2 or more blockers or 3 or more files.
 */
describe('deriveRiskTier — high rules', () => {
  it('DeriveRiskTier_AcceptanceTestLayer_ReturnsHigh', () => {
    const task: TaskInput = { id: 't-1', title: 'Acceptance test', testLayer: 'acceptance' };
    expect(deriveRiskTier(task)).toBe('high');
  });

  it('DeriveRiskTier_BlockedByAtLeastTwo_ReturnsHigh', () => {
    const task: TaskInput = {
      id: 't-2',
      title: 'Integrate dependent modules',
      blockedBy: ['t-a', 't-b'],
    };
    expect(deriveRiskTier(task)).toBe('high');
  });

  it('DeriveRiskTier_ThreeOrMoreFiles_ReturnsHigh', () => {
    const task: TaskInput = {
      id: 't-3',
      title: 'Refactor across modules',
      files: ['src/a.ts', 'src/b.ts', 'src/c.ts'],
    };
    expect(deriveRiskTier(task)).toBe('high');
  });

  /** One file that matches a high-risk glob gives `high` without another high signal. */
  it('DeriveRiskTier_SchemaContractGlobHit_ReturnsHigh', () => {
    const cases: TaskInput[] = [
      { id: 's-1', title: 'edit schema', files: ['src/events/schemas.ts'] },
      { id: 's-2', title: 'edit types', files: ['src/types/foo.ts'] },
      { id: 's-3', title: 'edit dts', files: ['dist/index.d.ts'] },
      { id: 's-4', title: 'edit api', files: ['src/api/handler.ts'] },
      { id: 's-5', title: 'edit contracts', files: ['src/contracts/order.ts'] },
    ];
    for (const task of cases) {
      expect(deriveRiskTier(task), task.id).toBe('high');
    }
  });

  it('DeriveRiskTier_HighRiskGlobsExported_NonEmpty', () => {
    expect(Array.isArray(HIGH_RISK_GLOBS)).toBe(true);
    expect(HIGH_RISK_GLOBS.length).toBeGreaterThan(0);
  });
});

/**
 * The planner value wins first, then the high rules, then the low rules. Medium is the default.
 * Low needs each file to match `LOW_RISK_GLOBS`, so a mix of low and other files gives medium.
 */
describe('deriveRiskTier — low / medium / override', () => {
  /** Schema and contract artifacts are shared-contract surfaces. They derive to high, even when a low-risk glob also matches the file. */
  it('DeriveRiskTier_SchemaArtifacts_ReturnHigh', () => {
    const cases: TaskInput[] = [
      { id: 'sa-1', title: 'proto reshape', files: ['proto/workflow.proto'] },
      { id: 'sa-2', title: 'openapi reshape', files: ['openapi.yaml'] },
      { id: 'sa-3', title: 'openapi json', files: ['spec/openapi.json'] },
      { id: 'sa-4', title: 'graphql reshape', files: ['src/gateway/queries.graphql'] },
    ];
    for (const task of cases) {
      expect(deriveRiskTier(task), task.id).toBe('high');
    }
  });

  it('DeriveRiskTier_DocConfigRenameOnlyFiles_ReturnsLow', () => {
    const cases: TaskInput[] = [
      { id: 'l-1', title: 'docs', files: ['docs/CHANGELOG.md', 'README.md'] },
      { id: 'l-2', title: 'config', files: ['package.json', 'tsconfig.json'] },
      { id: 'l-3', title: 'yaml', files: ['.github/ci.yml', 'config.yaml'] },
    ];
    for (const task of cases) {
      expect(deriveRiskTier(task), task.id).toBe('low');
    }
  });

  it('DeriveRiskTier_SingleModuleBehavior_DefaultsMedium', () => {
    const task: TaskInput = {
      id: 'm-1',
      title: 'Add validation logic',
      files: ['src/validate.ts'],
    };
    expect(deriveRiskTier(task)).toBe('medium');
  });

  it('DeriveRiskTier_NoFilesNoSignals_DefaultsMedium', () => {
    const task: TaskInput = { id: 'm-2', title: 'Tidy a helper' };
    expect(deriveRiskTier(task)).toBe('medium');
  });

  it('DeriveRiskTier_MixedLowAndUnknownFiles_ResolvesMedium', () => {
    const task: TaskInput = {
      id: 'm-3',
      title: 'Docs plus code',
      files: ['docs/README.md', 'src/handler.ts'],
    };
    expect(deriveRiskTier(task)).toBe('medium');
  });

  /** The planner value wins in both directions. It can lower a high task or raise a documentation task. */
  it('DeriveRiskTier_ExplicitPlannerValue_WinsOverDerivation', () => {
    const wouldBeHigh: TaskInput = {
      id: 'o-1',
      title: 'edit schema',
      files: ['src/events/schemas.ts'],
      riskTier: 'low',
    };
    expect(deriveRiskTier(wouldBeHigh)).toBe('low');

    const wouldBeLow: TaskInput = {
      id: 'o-2',
      title: 'docs',
      files: ['docs/CHANGELOG.md'],
      riskTier: 'high',
    };
    expect(deriveRiskTier(wouldBeLow)).toBe('high');
  });

  it('DeriveRiskTier_LowRiskGlobsExported_NonEmpty', () => {
    expect(Array.isArray(LOW_RISK_GLOBS)).toBe(true);
    expect(LOW_RISK_GLOBS.length).toBeGreaterThan(0);
  });

  /** For any task input, the derived tier is low, medium or high, and an explicit tier always wins. */
  it('DeriveRiskTier_Property_AlwaysValidTierAndOverrideWins', () => {
    const tierArb = fc.constantFrom('low', 'medium', 'high') as fc.Arbitrary<
      'low' | 'medium' | 'high'
    >;
    fc.assert(
      fc.property(
        fc.record({
          id: fc.string({ minLength: 1, maxLength: 12 }),
          title: fc.string({ maxLength: 40 }),
          files: fc.option(
            fc.array(fc.string({ minLength: 1, maxLength: 40 }), { maxLength: 6 }),
            { nil: undefined },
          ),
          blockedBy: fc.option(
            fc.array(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 5 }),
            { nil: undefined },
          ),
          testLayer: fc.option(
            fc.constantFrom('acceptance', 'integration', 'unit', 'property'),
            { nil: undefined },
          ) as fc.Arbitrary<'acceptance' | 'integration' | 'unit' | 'property' | undefined>,
          override: fc.option(tierArb, { nil: undefined }),
        }),
        (raw) => {
          const base: TaskInput = {
            id: raw.id,
            title: raw.title,
            ...(raw.files !== undefined ? { files: raw.files } : {}),
            ...(raw.blockedBy !== undefined ? { blockedBy: raw.blockedBy } : {}),
            ...(raw.testLayer !== undefined ? { testLayer: raw.testLayer } : {}),
          };
          const derived = deriveRiskTier(base);
          expect(['low', 'medium', 'high']).toContain(derived);

          if (raw.override !== undefined) {
            const overridden: TaskInput = { ...base, riskTier: raw.override };
            expect(deriveRiskTier(overridden)).toBe(raw.override);
          }
        },
      ),
    );
  });
});

/**
 * A task is boundary-touching when its test layer is integration or acceptance, or when a file matches `BOUNDARY_GLOBS`.
 * The tag is independent of the risk tier, and an explicit value wins.
 */
describe('deriveBoundaryTouching', () => {
  it('DeriveBoundaryTouching_IntegrationOrAcceptanceTestLayer_ReturnsTrue', () => {
    expect(deriveBoundaryTouching({ id: 'b-1', title: 'x', testLayer: 'integration' })).toBe(true);
    expect(deriveBoundaryTouching({ id: 'b-2', title: 'x', testLayer: 'acceptance' })).toBe(true);
  });

  it('DeriveBoundaryTouching_UnitOrPropertyTestLayer_NotBoundaryByLayer', () => {
    expect(deriveBoundaryTouching({ id: 'b-u', title: 'x', testLayer: 'unit', files: ['src/a.ts'] })).toBe(false);
    expect(deriveBoundaryTouching({ id: 'b-p', title: 'x', testLayer: 'property', files: ['src/a.ts'] })).toBe(false);
  });

  it('DeriveBoundaryTouching_IOAdapterGlobHit_ReturnsTrue', () => {
    const cases: TaskInput[] = [
      { id: 'a-1', title: 'x', files: ['src/adapters/cli.ts'] },
      { id: 'a-2', title: 'x', files: ['src/clients/http-client.ts'] },
      { id: 'a-3', title: 'x', files: ['src/io/reader.ts'] },
      { id: 'a-4', title: 'x', files: ['src/http/server.ts'] },
    ];
    for (const task of cases) {
      expect(deriveBoundaryTouching(task), task.id).toBe(true);
    }
  });

  it('DeriveBoundaryTouching_SchemaArtifactInScope_ReturnsTrue', () => {
    const cases: TaskInput[] = [
      { id: 'p-1', title: 'x', files: ['proto/order.proto'] },
      { id: 'p-2', title: 'x', files: ['openapi.yaml'] },
      { id: 'p-3', title: 'x', files: ['schema/user.graphql'] },
    ];
    for (const task of cases) {
      expect(deriveBoundaryTouching(task), task.id).toBe(true);
    }
  });

  /** One adapter file marks the task boundary-touching, but it does not make the task high risk. */
  it('DeriveBoundaryTouching_LowBlastSchemaAdapterEdit_TagIndependentOfRiskTier', () => {
    const task: TaskInput = { id: 'i-1', title: 'tweak adapter', files: ['src/adapters/cli.ts'] };
    expect(deriveBoundaryTouching(task)).toBe(true);
    expect(deriveRiskTier(task)).not.toBe('high');
  });

  it('DeriveBoundaryTouching_PlainSourceEdit_ReturnsFalse', () => {
    const task: TaskInput = { id: 'n-1', title: 'logic', files: ['src/validate.ts'] };
    expect(deriveBoundaryTouching(task)).toBe(false);
  });

  /** The explicit value sets the tag in both directions. */
  it('DeriveBoundaryTouching_ExplicitOverride_Wins', () => {
    const forceTrue: TaskInput = { id: 'o-1', title: 'plain', files: ['src/validate.ts'], boundaryTouching: true };
    expect(deriveBoundaryTouching(forceTrue)).toBe(true);
    const forceFalse: TaskInput = { id: 'o-2', title: 'adapter', files: ['src/adapters/cli.ts'], boundaryTouching: false };
    expect(deriveBoundaryTouching(forceFalse)).toBe(false);
  });

  it('DeriveBoundaryTouching_BoundaryGlobsExported_NonEmpty', () => {
    expect(Array.isArray(BOUNDARY_GLOBS)).toBe(true);
    expect(BOUNDARY_GLOBS.length).toBeGreaterThan(0);
  });
});
