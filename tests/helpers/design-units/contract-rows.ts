/**
 * Parses each stored design unit row of a store with the schemas of the Strategos package.
 * The check reads the raw rows of each stream, not the decode of the store, so a decode defect cannot hide a bad row.
 * A unit row must also agree with its unit in each column that the store copies from the unit.
 */
import {
  DesignUnitLinkV1Schema,
  DesignUnitResultV1Schema,
  DesignUnitStateV1Schema,
  DesignUnitV1Schema,
} from '@lvlup-sw/strategos-contracts';
import type { EventStore } from '../../../src/events/store.js';

/** The number of rows of each kind that the check parsed. */
export interface ContractRowCount {
  readonly units: number;
  readonly links: number;
  readonly states: number;
  readonly results: number;
}

/** Parses `value` with `parse`, or throws an error that names the row. */
function parsed<T>(where: string, value: unknown, parse: (value: unknown) => T): T {
  try {
    return parse(value);
  } catch (error) {
    throw new Error(`The design unit row ${where} does not parse with the schema of the package: ${String(error)}`);
  }
}

/**
 * Parses each unit, link, state and result row of each stream of `events`, and gives the number of rows of each kind.
 * The first row that the package refuses throws, with its stream, its list and its position.
 */
export function contractRowsOf(events: EventStore): ContractRowCount {
  let units = 0;
  let links = 0;
  let states = 0;
  let results = 0;
  for (const streamId of events.listStreams()) {
    const rows = events.readDesignUnits(streamId);
    rows.units.forEach((row, index) => {
      const unit = parsed(`${streamId}/units/${index}`, row.unit, text => DesignUnitV1Schema.parse(JSON.parse(String(text))));
      const columns = { reference: unit.reference, kind: unit.kind, unitId: unit.id, designVersion: unit.designVersion, title: unit.title, digest: unit.digest };
      const stored = { reference: row.reference, kind: row.kind, unitId: row.unitId, designVersion: row.designVersion, title: row.title, digest: row.digest };
      if (JSON.stringify(columns) !== JSON.stringify(stored)) {
        throw new Error(`The design unit row ${streamId}/units/${index} has columns that differ from its unit.`);
      }
      units += 1;
    });
    rows.links.forEach((row, index) => {
      parsed(`${streamId}/links/${index}`, { kind: row.kind, from: row.from, to: row.to }, value => DesignUnitLinkV1Schema.parse(value));
      links += 1;
    });
    rows.states.forEach((row, index) => {
      parsed(`${streamId}/states/${index}`, {
        reference: row.reference, state: row.state, timestamp: row.timestamp,
        trigger: { streamId, sequence: row.sequence, eventType: row.eventType },
      }, value => DesignUnitStateV1Schema.parse(value));
      states += 1;
    });
    rows.results.forEach((row, index) => {
      const result = parsed(`${streamId}/results/${index}`, row.result, text => DesignUnitResultV1Schema.parse(JSON.parse(String(text))));
      if (result.reference !== row.reference) {
        throw new Error(`The design unit row ${streamId}/results/${index} names ${row.reference}, but its result names ${result.reference}.`);
      }
      results += 1;
    });
  }
  return { units, links, states, results };
}
