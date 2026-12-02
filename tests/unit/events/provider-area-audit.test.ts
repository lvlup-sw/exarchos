// @oracle-sources: ../../../src/events/append-site-census.ts, ../../../src/events/registration-validate.ts
/**
 * Runs the provider-area audit over the real tree and over seeded censuses.
 *
 * The two oracles are independent. The census supplies each append and its area, and
 * `EFFECT_PROVIDERS` supplies the provider-to-area vocabulary. The audit module is the subject of
 * the test, so the oracle line does not name it.
 *
 * The two baselines are measurements, not suppression lists. The audit reports each entry on each
 * run, and this file pins the current tree so that neither set can grow unnoticed.
 * A disposition table in `src/` hides findings, so the baselines stay in this file.
 */

import { describe, it, expect } from 'vitest';
import { join } from 'node:path';

import { scanAppendSites, type AppendSiteCensus } from '../../../src/events/append-site-census.js';
import { auditProviderAreas } from '../../../src/events/provider-area-audit.js';
import { EVIDENCE_DISCRIMINANT_CONSTANTS } from '../../../src/verbs/gates/gate-ownership-census.js';
import type { EventRegistration } from '../../../src/events/event-registration.js';
import type { EffectProvider } from '../../../src/events/providers.js';
import { scanEvidenceEmission } from '../../../tools/test-helpers/evidence-emission-scanner.js';

const SOURCE_ROOT = join(process.cwd(), 'src');

/**
 * The definite faults. Each append is inside the area of a provider that the annotation does not
 * name, so one of the two claims is false.
 *
 * The list must only shrink. It is empty, because the ledger-only cancel compensation no longer
 * appends `worktree.adopted` in `workflow/`.
 */
const MEASURED_CONTRADICTIONS: readonly string[] = Object.freeze([]);

/**
 * The structural gap. Each append is in an area that no provider owns, so no annotation over the
 * current vocabulary is correct.
 *
 * This list is empty. The last append in the process hook is an operation record.
 */
const MEASURED_UNGOVERNED: readonly string[] = Object.freeze([]);

/** A census carrying exactly the sites a test supplies. */
function censusOf(modulesByEvent: Record<string, readonly string[]>): AppendSiteCensus {
  return {
    modulesByEvent: new Map(Object.entries(modulesByEvent)),
    unresolved: [],
    scannedModuleCount: 1,
  };
}

const capability = (
  provider: string,
  lifecycle: 'active' | 'planned' = 'active',
): EventRegistration =>
  ({ lifecycle, tier: 'capability', provider, consumedBy: ['workflow-state@v1'] }) as EventRegistration;

/**
 * Two providers, so a seeded append can land in another provider's area.
 * The live map has one provider. These rows exist only in this fixture.
 */
const FIXTURE_PROVIDERS: readonly EffectProvider[] = Object.freeze([
  { tool: 'remit_workflow', area: 'workflow/', owner: 'workflow', effectClass: 'filesystem' },
  { tool: 'remit_orchestrate', area: 'verbs/', owner: 'orchestration', effectClass: 'filesystem' },
]);

describe('provider-area audit', () => {
  /**
   * The test asserts the population counts before the findings.
   * A scan that reads nothing gives an empty finding set, which looks the same as a clean tree.
   */
  it('ProviderArea_LiveTree_MatchesTheMeasuredBaselines', async () => {
    const census = await scanAppendSites(
      SOURCE_ROOT,
      scanEvidenceEmission,
      EVIDENCE_DISCRIMINANT_CONSTANTS,
    );

    expect(census.scannedModuleCount, 'the scan read no modules').toBeGreaterThan(500);
    expect(census.modulesByEvent.size, 'the scan resolved fewer append events than the live tree holds').toBeGreaterThanOrEqual(16);
    expect([...census.modulesByEvent.keys()]).toEqual(
      expect.arrayContaining(['gate.executed', 'admission.evidence-recorded', 'task.completed']),
    );

    const audit = auditProviderAreas(census);
    expect(audit.subjectCount, 'no capability registration was assessed').toBeGreaterThanOrEqual(32);
    expect(audit.measuredCount, 'the live task and gate producers still append capability events').toBeGreaterThanOrEqual(3);

    expect(
      audit.contradictions
        .map((d) => `${d.event} -> ${d.module} (owned by ${d.owningProvider})`)
        .sort(),
    ).toEqual([...MEASURED_CONTRADICTIONS].sort());

    expect(audit.ungoverned.map((d) => `${d.event} -> ${d.module}`).sort()).toEqual(
      [...MEASURED_UNGOVERNED].sort(),
    );
  }, 120_000);

  /**
   * `remit_workflow` owns `workflow/`, and the seeded append is in `verbs/`, which
   * `remit_orchestrate` owns. The same registration with the append in `workflow/` is clean,
   * so the area causes the finding and the fixture does not.
   */
  it('ProviderArea_AppendInAnotherProvidersArea_IsAContradiction', () => {
    const audit = auditProviderAreas(censusOf({ 'seeded.event': ['verbs/somewhere.ts'] }), {
      'seeded.event': capability('remit_workflow'),
    }, FIXTURE_PROVIDERS);

    expect(audit.ok).toBe(false);
    expect(audit.contradictions).toHaveLength(1);
    expect(audit.contradictions[0]?.owningProvider).toBe('remit_orchestrate');
    expect(audit.ungoverned).toEqual([]);

    const inside = auditProviderAreas(censusOf({ 'seeded.event': ['workflow/somewhere.ts'] }), {
      'seeded.event': capability('remit_workflow'),
    }, FIXTURE_PROVIDERS);
    expect(inside.ok).toBe(true);
    expect(inside.contradictions).toEqual([]);
    expect(inside.measuredCount).toBe(1);
  });

  /**
   * A tool calls modules outside its area, so an append in an area that no provider owns does not
   * prove that the annotation is wrong. The append must not fail the audit, but the audit must
   * report it.
   */
  it('ProviderArea_AppendOutsideEveryArea_IsUngovernedNotAFault', () => {
    const audit = auditProviderAreas(censusOf({ 'seeded.event': ['tasks/tools.ts'] }), {
      'seeded.event': capability('remit_orchestrate'),
    }, FIXTURE_PROVIDERS);

    expect(audit.contradictions).toEqual([]);
    expect(audit.ok, 'an ungoverned append must not read as a contradiction').toBe(true);
    expect(audit.ungoverned).toHaveLength(1);
    expect(audit.ungoverned[0]?.module).toBe('tasks/tools.ts');
  });

  /**
   * The audit lists an `active` registration with no measured site as unmeasured, not as a
   * contradiction. It does not list a `planned` registration, which has no emitter by design.
   */
  it('ProviderArea_NoMeasuredSite_IsCountedNotReported', () => {
    const active = auditProviderAreas(censusOf({}), {
      'seeded.event': capability('remit_workflow'),
    }, FIXTURE_PROVIDERS);
    expect(active.contradictions).toEqual([]);
    expect(active.measuredCount).toBe(0);
    expect(active.unmeasured).toEqual([
      { event: 'seeded.event', declaredProvider: 'remit_workflow' },
    ]);

    const planned = auditProviderAreas(censusOf({}), {
      'seeded.event': capability('remit_workflow', 'planned'),
    }, FIXTURE_PROVIDERS);
    expect(planned.unmeasured).toEqual([]);
  });

  it('ProviderArea_UnresolvableProviderId_IsLeftToTheWeldGate', () => {
    const audit = auditProviderAreas(censusOf({ 'seeded.event': ['verbs/somewhere.ts'] }), {
      'seeded.event': capability('remit_not_a_tool'),
    });
    expect(audit.contradictions).toEqual([]);
    expect(audit.subjectCount).toBe(0);
  });
});
