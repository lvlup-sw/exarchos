// @oracle-sources: ../../../src/events/consumer-closure-audit.ts, live reducer IDs and the seeded consumer population declared in this test
// The audit reads the annotation table. This file builds the live consumer population
// from the reducers, because the events layer cannot import the projections. This file
// is the one place where the two sides meet.
/**
 * Consumer closure: every declared `consumedBy` names a consumer that exists.
 *
 * `ConsumerId` is an open `string` reference. The non-empty tuple rejects an empty consumer
 * list, but a list can name a deleted reducer. Such a registration boots clean and points at
 * nothing. Each `consumedBy` entry must resolve into the live population.
 */

import { describe, it, expect } from 'vitest';

import { auditConsumerClosure } from '../../../src/events/consumer-closure-audit.js';
import type { EventRegistration } from '../../../src/events/event-registration.js';
import { workflowStateReducer } from '../../../src/projections/workflow-state/reducer.js';
import { createWorktreesReducer } from '../../../src/verbs/worktree/projections/worktrees.js';

/**
 * The live consumer population: every reducer id. The workflow views that once named consumers are deleted.
 * This file imports each reducer, so a deleted reducer breaks the file at the import.
 * The population cannot shrink without a failure of this suite.
 */
function liveConsumerPopulation(): ReadonlySet<string> {
  return new Set([
    workflowStateReducer.id,
    createWorktreesReducer().id,
  ]);
}

describe('consumer closure', () => {
  /**
   * The case first checks the population, which must hold every reducer id.
   * With a partial population, the audit reports a miss for a consumer that exists.
   * The case then checks the counts of the audit. A clean verdict over zero rows read nothing.
   */
  it('ConsumerClosure_LiveTree_EveryConsumedByResolves', () => {
    const population = liveConsumerPopulation();

    expect(population.size, 'the live population is not every reducer').toBe(2);
    expect(population.has('workflow-state@v1')).toBe(true);
    expect(population.has('worktrees@v1')).toBe(true);

    const audit = auditConsumerClosure(population);

    expect(audit.rowsWithConsumers, 'no registration carries a consumedBy').toBeGreaterThan(25);
    expect(audit.referencedConsumerCount, 'each live consumer must be referenced').toBe(population.size);

    expect(audit.unresolved, 'a consumedBy names a consumer that does not exist').toEqual([]);
    expect(audit.ok).toBe(true);
  });

  /**
   * The kill probe over the live annotations. The case removes one real consumer from the
   * population, and the audit must report that consumer and no other.
   */
  it('ConsumerClosure_DeletedConsumer_IsNamed', () => {
    const population = new Set(liveConsumerPopulation());
    population.delete(workflowStateReducer.id);

    const audit = auditConsumerClosure(population);

    expect(audit.ok).toBe(false);
    expect(audit.unresolved.length).toBeGreaterThan(0);
    expect(new Set(audit.unresolved.map((row) => row.consumer))).toEqual(
      new Set([workflowStateReducer.id]),
    );
  });

  /** The audit over seeded annotations. The finding carries the event, the tier, and the missing consumer. */
  it('ConsumerClosure_SeededGhostConsumer_IsNamedWithItsEvent', () => {
    const annotations: Readonly<Record<string, EventRegistration>> = {
      'seeded.event': {
        lifecycle: 'active',
        tier: 'capability',
        provider: 'exarchos_orchestrate',
        consumedBy: ['ghost-consumer@v1'],
      },
    };

    const audit = auditConsumerClosure(new Set(['real-consumer@v1']), annotations);

    expect(audit.ok).toBe(false);
    expect(audit.rowsWithConsumers).toBe(1);
    expect(audit.unresolved).toHaveLength(1);
    expect(audit.unresolved[0]?.event).toBe('seeded.event');
    expect(audit.unresolved[0]?.tier).toBe('capability');
    expect(audit.unresolved[0]?.consumer).toBe('ghost-consumer@v1');
  });

  /** An audit with no population measured nothing, so it must not report a clean tree. */
  it('ConsumerClosure_EmptyPopulation_FailsClosed', () => {
    const audit = auditConsumerClosure(new Set<string>());

    expect(audit.ok).toBe(false);
    expect(audit.livePopulationSize).toBe(0);
  });
});
