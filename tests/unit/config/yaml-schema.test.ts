import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { ProjectConfigSchema, FullRemitConfigSchema } from '../../../src/config/yaml-schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('ProjectConfigSchema', () => {
  it('ProjectConfigSchema_EmptyObject_Passes', () => {
    const result = ProjectConfigSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('ProjectConfigSchema_FullConfig_Passes', () => {
    const result = ProjectConfigSchema.safeParse({
      review: {
        dimensions: { D1: 'blocking', D3: 'warning', D5: 'disabled' },
        gates: { 'security-scan': { enabled: true, blocking: true } },
      },
      workflow: { 'skip-phases': ['plan-review'], 'max-plan-revisions': 2, 'required-reviews': ['D1'] },
      agents: { 'tier-models': { low: 'sonnet' } },
    });
    expect(result.success).toBe(true);
  });

  it('ProjectConfigSchema_DimensionShorthand_Passes', () => {
    const result = ProjectConfigSchema.safeParse({ review: { dimensions: { D3: 'warning' } } });
    expect(result.success).toBe(true);
  });

  it('ProjectConfigSchema_DimensionLongform_Passes', () => {
    const result = ProjectConfigSchema.safeParse({ review: { dimensions: { D3: { severity: 'warning' } } } });
    expect(result.success).toBe(true);
  });

  it('ProjectConfigSchema_InvalidDimensionKey_Fails', () => {
    const result = ProjectConfigSchema.safeParse({ review: { dimensions: { D6: 'blocking' } } });
    expect(result.success).toBe(false);
  });

  it('ProjectConfigSchema_GateConfig_ValidatesParams', () => {
    const result = ProjectConfigSchema.safeParse({ review: { gates: { 'tdd-compliance': { blocking: false, params: { 'coverage-threshold': 80 } } } } });
    expect(result.success).toBe(true);
  });

  it('ProjectConfigSchema_UnknownTopLevelKey_Fails', () => {
    const result = ProjectConfigSchema.safeParse({ foo: 1 });
    expect(result.success).toBe(false);
  });

  it('ProjectConfigSchema_UnknownVcsKey_Fails', () => {
    expect(ProjectConfigSchema.safeParse({ vcs: { provider: 'github' } }).success).toBe(false);
  });

  it('ProjectConfigSchema_SkipPhases_AcceptsStringArray', () => {
    const result = ProjectConfigSchema.safeParse({ workflow: { 'skip-phases': ['plan-review'] } });
    expect(result.success).toBe(true);
  });

  /** The bound is an integer from 1 to 10. */
  it('ProjectConfigSchema_MaxPlanRevisions_ValidatesRange', () => {
    expect(ProjectConfigSchema.safeParse({ workflow: { 'max-plan-revisions': 0 } }).success).toBe(false);
    expect(ProjectConfigSchema.safeParse({ workflow: { 'max-plan-revisions': 3 } }).success).toBe(true);
    expect(ProjectConfigSchema.safeParse({ workflow: { 'max-plan-revisions': 11 } }).success).toBe(false);
  });

  describe('default .remit.yml', () => {
    /**
     * The committed `.remit.yml` holds project keys of `ProjectConfigSchema` and toolchain keys of
     * `RemitConfigSchema`. Only `FullRemitConfigSchema` accepts both sets of keys.
     */
    it('FullRemitConfigSchema_DefaultRemitYml_ParsesSuccessfully', () => {
      const content = readFileSync(resolve(__dirname, '../../../.remit.yml'), 'utf-8');
      const parsed = parseYaml(content);
      expect(FullRemitConfigSchema.safeParse(parsed).success).toBe(true);
    });

    /** The merged schema is strict: it rejects a top-level key that is valid in neither schema. */
    it('FullRemitConfigSchema_TypoTopLevelKey_StillRejected', () => {
      const content = readFileSync(resolve(__dirname, '../../../.remit.yml'), 'utf-8');
      const parsed = parseYaml(content) as Record<string, unknown>;
      const withTypo = { ...parsed, mutaton: parsed.mutation };
      delete (withTypo as { mutation?: unknown }).mutation;
      const result = FullRemitConfigSchema.safeParse(withTypo);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((i) => i.code === 'unrecognized_keys'),
        ).toBe(true);
      }
    });
  });

  describe('verification section', () => {
    it('ProjectConfigSchema_VerificationRetiredGateName_RejectsAtParse', () => {
      const result = ProjectConfigSchema.safeParse({
        verification: { policy: { medium: ['check_static_analysis', 'check_test_adequacy'] } },
      });
      expect(result.success).toBe(false);
    });

    /** All six cells, three base and three boundary, accept an ordered list of gate names. */
    it('ProjectConfigSchema_VerificationPolicyValidCells_Parses', () => {
      const result = ProjectConfigSchema.safeParse({
        verification: {
          policy: {
            low: ['check_static_analysis'],
            medium: ['check_static_analysis'],
            high: ['check_static_analysis', 'check_integration_suite'],
            boundary: {
              low: ['check_static_analysis', 'check_contract_drift'],
              medium: ['check_static_analysis', 'check_contract_drift', 'check_mock_boundary'],
              high: ['check_static_analysis', 'check_integration_suite', 'check_contract_drift', 'check_mock_boundary'],
            },
          },
        },
      });
      expect(result.success).toBe(true);
    });

    it('ProjectConfigSchema_VerificationUnknownGateName_RejectsAtParse', () => {
      const result = ProjectConfigSchema.safeParse({
        verification: { policy: { low: ['check_does_not_exist'] } },
      });
      expect(result.success).toBe(false);
    });

    it('ProjectConfigSchema_VerificationDuplicateGateInCell_Rejects', () => {
      const result = ProjectConfigSchema.safeParse({
        verification: { policy: { low: ['check_static_analysis', 'check_static_analysis'] } },
      });
      expect(result.success).toBe(false);
    });

    /** A typo must fail the parse at each level: the section, the base cells and the boundary cells. */
    it('ProjectConfigSchema_VerificationUnknownKey_RejectsStrict', () => {
      const topLevelTypo = ProjectConfigSchema.safeParse({
        verification: { policy: {}, extra: true },
      });
      expect(topLevelTypo.success).toBe(false);

      const cellTypo = ProjectConfigSchema.safeParse({
        verification: { policy: { lowww: ['check_static_analysis'] } },
      });
      expect(cellTypo.success).toBe(false);

      const boundaryTypo = ProjectConfigSchema.safeParse({
        verification: { policy: { boundary: { lowww: ['check_static_analysis'] } } },
      });
      expect(boundaryTypo.success).toBe(false);
    });

    /** An empty array is valid. It means that the cell runs no gate. */
    it('ProjectConfigSchema_VerificationEmptyCellArray_Parses', () => {
      const result = ProjectConfigSchema.safeParse({
        verification: { policy: { low: [] } },
      });
      expect(result.success).toBe(true);
    });

    it('ProjectConfigSchema_VerificationOmitted_IsValid', () => {
      const result = ProjectConfigSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.verification).toBeUndefined();
      }
    });
  });

  describe('agents section', () => {
    it('ProjectConfigSchema_AgentsTierModels_AcceptsPartialMap', () => {
      expect(ProjectConfigSchema.safeParse({ agents: { 'tier-models': { medium: 'opus' } } }).success).toBe(true);
    });

    it('ProjectConfigSchema_AgentsTierModels_RejectsInvalidModelAndTier', () => {
      expect(ProjectConfigSchema.safeParse({ agents: { 'tier-models': { low: 'gpt4' } } }).success).toBe(false);
      expect(ProjectConfigSchema.safeParse({ agents: { 'tier-models': { critical: 'opus' } } }).success).toBe(false);
    });
  });

  /**
   * The inactive keys are gone from the strict schema. Each one gives an `unrecognized_keys` issue at its parent.
   * The issue names the key, or the whole block when the block is gone.
   */
  describe('removed keys', () => {
    it.each([
      ['agents.default-model', { agents: { 'default-model': 'opus' } }, ['agents'], 'default-model'],
      ['agents.models', { agents: { models: { implementer: 'opus' } } }, ['agents'], 'models'],
      ['tools.default-branch', { tools: { 'default-branch': 'main' } }, [], 'tools'],
      ['tools.commit-style', { tools: { 'commit-style': 'conventional' } }, [], 'tools'],
      ['tools.pr-template', { tools: { 'pr-template': 'PR.md' } }, [], 'tools'],
      ['tools.auto-merge', { tools: { 'auto-merge': true } }, [], 'tools'],
      ['tools.pr-strategy', { tools: { 'pr-strategy': 'single' } }, [], 'tools'],
      ['plugins.impeccable', { plugins: { impeccable: { enabled: true } } }, [], 'plugins'],
      ['workflow.max-fix-cycles', { workflow: { 'max-fix-cycles': 3 } }, ['workflow'], 'max-fix-cycles'],
      ['workflow.phases', { workflow: { phases: { review: { 'human-checkpoint': false } } } }, ['workflow'], 'phases'],
      ['review.routing', { review: { routing: { 'coderabbit-threshold': 0.5 } } }, ['review'], 'routing'],
      ['prune', { prune: { 'max-batch-size': 10 } }, [], 'prune'],
      ['checkpoint', { checkpoint: { 'operation-threshold': 10 } }, [], 'checkpoint'],
      ['handoffLint', { handoffLint: { hardFail: false } }, [], 'handoffLint'],
      ['cli.followPollIntervalMs', { cli: { followPollIntervalMs: 250 } }, [], 'cli'],
      ['hooks.on', { hooks: { on: {} } }, [], 'hooks'],
    ])('FullRemitConfigSchema_RemovedKey_%s_IsRefused', (_key, document, parent, unknown) => {
      const result = FullRemitConfigSchema.safeParse(document);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual([
          expect.objectContaining({ code: 'unrecognized_keys', path: parent, keys: [unknown] }),
        ]);
      }
    });
  });
});
