/**
 * The prepare fold gives the terminal state of a unit in another stream to the lifecycle table as the state before the row.
 * The test replaces the table of the contract module with a changed table and keeps each other export real.
 * A fold that dropped such a unit with a rule of its own fails this test.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, a changed copy of that table, literal units and literal expected states
 */
import type * as Contracts from '@lvlup-sw/strategos-contracts';
import { DesignUnitLifecycleV1Schema, type DesignUnitLifecycleV1, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { foldPreparedUnits } from '../../../../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../../../../src/storage/sqlite/design-unit-rows.js';

/** The table that the mocked contract module gives. With no table, the module gives the real table. */
const holder = vi.hoisted(() => ({ table: undefined as DesignUnitLifecycleV1 | undefined }));

vi.mock('@lvlup-sw/strategos-contracts', async (importOriginal) => {
  const real = await importOriginal<typeof Contracts>();
  return {
    ...real,
    get DESIGN_UNIT_LIFECYCLE() {
      return holder.table ?? real.DESIGN_UNIT_LIFECYCLE;
    },
  };
});

/** The real table of the contract, read past the mock. */
const REAL = (await vi.importActual<typeof Contracts>('@lvlup-sw/strategos-contracts')).DESIGN_UNIT_LIFECYCLE;

/** The real table with one more transition: from `superseded` to `revised` at a prepared row that changes the text of the unit. */
function tableWithTransitionOutOfSuperseded(): DesignUnitLifecycleV1 {
  const table = DesignUnitLifecycleV1Schema.parse(JSON.parse(JSON.stringify(REAL)));
  return {
    ...table,
    transitions: [...table.transitions, {
      from: 'superseded', to: 'revised', trigger: { eventType: 'workflow.prepared' },
      guard: { kind: 'property-comparison', property: { name: 'unit.textChanged', scalarKind: 'boolean', isNullable: false },
        operator: 'equal', value: { kind: 'boolean', value: true } },
    }],
  };
}

/** A requirement unit of the workflow `old` at a design version. The digest stands for the text. */
function requirement(version: number, text: string): DesignUnitV1 {
  return { kind: 'requirement', reference: `old#DR-1@${version}`, feature: 'old', id: 'DR-1', designVersion: version, title: 'DR-1', text,
    digest: `sha256:${text.charCodeAt(0).toString(16).padStart(64, '0')}` };
}

const trigger = (sequence: number, timestamp: string) => ({ sequence, type: 'workflow.prepared', timestamp });

/** The states of the rows after version 2 of `old` changes the text of the first version, which another stream holds as superseded. */
function statesAfterSecondVersion(): string[][] {
  const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(3, '2026-12-01T00:00:00.000Z'), { designVersion: 1, units: [requirement(1, 'A')], links: [] });
  const second = foldPreparedUnits(first, trigger(8, '2026-12-03T00:00:00.000Z'), { designVersion: 2, units: [requirement(2, 'C')], links: [] },
    undefined, reference => (reference === 'old#DR-1@1' ? 'superseded' : undefined));
  return second.states.map(state => [state.reference, state.state]);
}

afterEach(() => {
  holder.table = undefined;
});

describe('the prepare fold and a unit that is terminal in another stream', () => {
  /** The real table has no transition out of `superseded`, so the earlier version gets no revised row. */
  it('RealTable_WritesNoRowForTheSupersededUnit', () => {
    expect(statesAfterSecondVersion()).toEqual([['old#DR-1@1', 'approved'], ['old#DR-1@2', 'approved']]);
  });

  /** A changed table with a transition out of `superseded` gives the earlier version the state that the table picks. */
  it('TableWithTransitionOutOfSuperseded_IsFollowedAtPrepare', () => {
    holder.table = tableWithTransitionOutOfSuperseded();
    expect(statesAfterSecondVersion()).toEqual([['old#DR-1@1', 'approved'], ['old#DR-1@2', 'approved'], ['old#DR-1@1', 'revised']]);
  });
});
