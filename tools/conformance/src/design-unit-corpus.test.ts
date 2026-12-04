/**
 * The shared corpus of design units that the Strategos package ships.
 * Each example must parse with the schema of the package that the index names, and the parse must keep each field.
 * The design unit store must write each example as rows and read it back unchanged.
 * Each case must parse only when the index marks it valid, and the store must refuse each unit or result case that the package refuses.
 * @oracle-sources: design-units/index.json of @lvlup-sw/strategos-contracts, its examples and cases
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import {
  DESIGN_UNIT_LIFECYCLE,
  DesignUnitLifecycleV1Schema,
  DesignUnitLinkV1Schema,
  DesignUnitResultV1Schema,
  DesignUnitStateV1Schema,
  DesignUnitV1Schema,
  type DesignUnitLinkV1,
  type DesignUnitResultV1,
  type DesignUnitStateV1,
  type DesignUnitV1,
} from '@lvlup-sw/strategos-contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EventStore } from '../../../src/events/store.js';
import {
  decodeDesignUnitRows,
  readDesignUnit,
  readDesignUnitStore,
} from '../../../src/projections/views/design-units/store.js';
import {
  EMPTY_DESIGN_UNIT_ROWS,
  type DesignUnitRow,
  type DesignUnitRowSet,
} from '../../../src/storage/sqlite/design-unit-rows.js';
import { makeTempDir, rmrfAsync } from '../../test-helpers/temp-dir.js';

/** The directory of the corpus in the installed package. The package exports its files under `design-units/`. */
const CORPUS = path.dirname(createRequire(import.meta.url).resolve('@lvlup-sw/strategos-contracts/design-units/index.json'));

/** The schema of each name that the index can give. */
const SCHEMAS = {
  DesignUnitV1: DesignUnitV1Schema,
  DesignUnitLinkV1: DesignUnitLinkV1Schema,
  DesignUnitStateV1: DesignUnitStateV1Schema,
  DesignUnitResultV1: DesignUnitResultV1Schema,
  DesignUnitLifecycleV1: DesignUnitLifecycleV1Schema,
};

/** A schema name of the index. */
const SchemaNameSchema = z.enum(['DesignUnitV1', 'DesignUnitLinkV1', 'DesignUnitStateV1', 'DesignUnitResultV1', 'DesignUnitLifecycleV1']);

/** The index of the corpus: each example with its schema, and each case with its schema, its verdict and its rule. */
const IndexSchema = z.strictObject({
  examples: z.array(z.strictObject({ path: z.string().min(1), schema: SchemaNameSchema })),
  cases: z.array(z.strictObject({
    name: z.string().min(1), path: z.string().min(1), schema: SchemaNameSchema, valid: z.boolean(), rule: z.string().min(1),
  })),
});

/** Reads a JSON file of the corpus. */
function corpusFile(relative: string): unknown {
  const value: unknown = JSON.parse(readFileSync(path.join(CORPUS, relative), 'utf8'));
  return value;
}

/** The parsed index of the corpus. */
const INDEX = IndexSchema.parse(corpusFile('index.json'));

/** Each example of `schema`, parsed with that schema, in the order of the index. */
function examplesOf<T>(schema: z.infer<typeof SchemaNameSchema>, parse: (value: unknown) => T): T[] {
  return INDEX.examples.filter(entry => entry.schema === schema).map(entry => parse(corpusFile(entry.path)));
}

/** The feature of a unit reference: the text before `#`. */
function featureOf(reference: string): string {
  const feature = reference.split('#')[0];
  if (feature === undefined || feature.length === 0) throw new Error(`The reference '${reference}' names no feature.`);
  return feature;
}

/** The row of a unit, as the store keeps it. */
function unitRow(unit: DesignUnitV1): DesignUnitRow {
  return { reference: unit.reference, kind: unit.kind, unitId: unit.id, designVersion: unit.designVersion,
    title: unit.title, digest: unit.digest, unit: JSON.stringify(unit) };
}

/** The rows of each stream that hold the examples: units and results by feature, links by their source, states by their trigger. */
function rowsOfExamples(
  units: readonly DesignUnitV1[], links: readonly DesignUnitLinkV1[], states: readonly DesignUnitStateV1[], results: readonly DesignUnitResultV1[],
): Map<string, DesignUnitRowSet> {
  const streams = new Map<string, { units: DesignUnitRow[]; links: DesignUnitLinkV1[]; states: DesignUnitRowSet['states'][number][]; results: DesignUnitRowSet['results'][number][] }>();
  const of = (streamId: string) => {
    const found = streams.get(streamId);
    if (found !== undefined) return found;
    const created = { units: [], links: [], states: [], results: [] };
    streams.set(streamId, created);
    return created;
  };
  for (const unit of units) of(featureOf(unit.reference)).units.push(unitRow(unit));
  for (const link of links) of(featureOf(link.from)).links.push(link);
  for (const state of states) {
    of(state.trigger.streamId).states.push({ reference: state.reference, state: state.state, sequence: state.trigger.sequence,
      eventType: state.trigger.eventType, timestamp: state.timestamp });
  }
  results.forEach((result, index) => {
    of(featureOf(result.reference)).results.push({ reference: result.reference, sequence: index + 1, eventType: 'execution.settled',
      timestamp: `2026-12-01T00:00:0${index}.000Z`, result: JSON.stringify(result) });
  });
  return new Map([...streams].map(([streamId, rows]) => [streamId, { ...EMPTY_DESIGN_UNIT_ROWS, ...rows }]));
}

/** A text field of a case object, or a placeholder when the case lacks it. The store decode reads only the JSON text of the row. */
function textOf(value: unknown, key: string): string {
  if (typeof value !== 'object' || value === null) return '';
  const field: unknown = Reflect.get(value, key);
  return typeof field === 'string' ? field : '';
}

/** The row set of one stream that holds `value` as its one unit or its one result. */
function rowsOfCase(schema: 'DesignUnitV1' | 'DesignUnitResultV1', value: unknown): DesignUnitRowSet {
  const text = JSON.stringify(value);
  const reference = textOf(value, 'reference');
  if (schema === 'DesignUnitV1') {
    return { ...EMPTY_DESIGN_UNIT_ROWS, units: [{ reference, kind: textOf(value, 'kind'), unitId: textOf(value, 'id'), designVersion: 1,
      title: textOf(value, 'title'), digest: textOf(value, 'digest'), unit: text }] };
  }
  return { ...EMPTY_DESIGN_UNIT_ROWS, results: [{ reference, sequence: 1, eventType: 'execution.settled', timestamp: '2026-12-01T00:00:00.000Z', result: text }] };
}

describe('the design unit corpus of the Strategos package', () => {
  /** The index lists each file of the corpus once, each file that it lists exists, and each schema has at least one example. */
  it('Index_ListsEachFileOfTheCorpusOnce', () => {
    const listed = [...INDEX.examples.map(entry => entry.path), ...INDEX.cases.map(entry => entry.path)].sort();
    const files = readdirSync(CORPUS, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.json') && file !== 'index.json').map(file => file.split(path.sep).join('/')).sort();
    expect(listed).toEqual(files);
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(INDEX.examples.map(entry => entry.schema))).toEqual(new Set(SchemaNameSchema.options));
    expect(INDEX.cases.some(entry => entry.valid)).toBe(true);
    expect(INDEX.cases.some(entry => !entry.valid)).toBe(true);
  });

  /** Each example parses with the schema that the index names, and the parse keeps each field of the example. */
  it.each(INDEX.examples)('Example_$path_ParsesWithItsSchema', ({ path: file, schema }) => {
    const example = corpusFile(file);
    expect(SCHEMAS[schema].parse(example)).toEqual(example);
  });

  /** The lifecycle example of the corpus is the lifecycle table that the package exports. */
  it('LifecycleExample_IsTheTableOfThePackage', () => {
    expect(examplesOf('DesignUnitLifecycleV1', value => DesignUnitLifecycleV1Schema.parse(value))).toEqual([DESIGN_UNIT_LIFECYCLE]);
  });

  /** Each case parses with its schema only when the index marks it valid. */
  it.each(INDEX.cases)('Case_$name_ParsesOnlyWhenValid', ({ path: file, schema, valid }) => {
    expect(SCHEMAS[schema].safeParse(corpusFile(file)).success).toBe(valid);
  });

  /**
   * The store decode parses the JSON text of a unit row or a result row.
   * So it accepts each valid unit or result case, and it refuses each other one.
   * A link or a state row has typed columns, which cannot hold an extra or a missing field, so the schema alone checks those cases.
   */
  it('StoreDecode_AcceptsEachValidUnitAndResultCase_AndRefusesEachOtherOne', () => {
    const cases = INDEX.cases.flatMap(entry => entry.schema === 'DesignUnitV1' || entry.schema === 'DesignUnitResultV1' ? [{ ...entry, schema: entry.schema }] : []);
    expect(cases.length).toBeGreaterThan(0);
    for (const entry of cases) {
      const decode = () => decodeDesignUnitRows('corpus', rowsOfCase(entry.schema, corpusFile(entry.path)));
      if (entry.valid) expect(decode, entry.name).not.toThrow();
      else expect(decode, entry.name).toThrow();
    }
  });

  /**
   * The store writes each unit, link, state and result example as rows of its stream, and the reads of the store give each example back.
   * The read of one unit gives the unit and each state example of its reference.
   */
  it('Store_WritesEachExample_AndItsReadsGiveTheExampleBack', async () => {
    const units = examplesOf('DesignUnitV1', value => DesignUnitV1Schema.parse(value));
    const links = examplesOf('DesignUnitLinkV1', value => DesignUnitLinkV1Schema.parse(value));
    const states = examplesOf('DesignUnitStateV1', value => DesignUnitStateV1Schema.parse(value));
    const results = examplesOf('DesignUnitResultV1', value => DesignUnitResultV1Schema.parse(value));
    const root = makeTempDir('design-unit-corpus-');
    const events = new EventStore(path.join(root, 'state'));
    try {
      await events.initialize();
      const streams = rowsOfExamples(units, links, states, results);
      for (const [streamId, rows] of streams) events.replaceDesignUnits(streamId, rows);
      for (const streamId of streams.keys()) {
        const store = readDesignUnitStore(events, streamId);
        expect(store.units).toEqual(units.filter(unit => featureOf(unit.reference) === streamId));
        expect(store.links).toEqual(links.filter(link => featureOf(link.from) === streamId));
        expect(store.states).toEqual(states.filter(state => state.trigger.streamId === streamId));
        expect(store.results.map(entry => entry.result)).toEqual(results.filter(result => featureOf(result.reference) === streamId));
      }
      for (const unit of units) {
        const record = readDesignUnit(events, unit.reference);
        expect(record?.unit).toEqual(unit);
        expect(record?.states).toEqual(states.filter(state => state.reference === unit.reference));
      }
      expect(units.length * links.length * states.length * results.length).toBeGreaterThan(0);
    } finally {
      events.close();
      await rmrfAsync(root);
    }
  });
});
