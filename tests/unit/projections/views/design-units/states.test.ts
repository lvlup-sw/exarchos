/**
 * The states `revised` and `superseded` of the design unit fold, and the query of a unit with no version on the store.
 * @oracle-sources: ../../../../../src/projections/views/design-units/store.ts, literal units and literal expected states
 */
import path from 'node:path';
import type { DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { EventStore } from '../../../../../src/events/store.js';
import {
  foldPreparedUnits,
  readDesignUnit,
  resolveUnitReference,
  terminalStateOf,
} from '../../../../../src/projections/views/design-units/store.js';
import { supersedesFindings } from '../../../../../src/projections/views/design-units/supersedes.js';
import { EMPTY_DESIGN_UNIT_ROWS, type DesignUnitRowSet } from '../../../../../src/storage/sqlite/design-unit-rows.js';
import { readDesignRecord } from '../../../../../src/workflow/design-record/read.js';
import { makeTempDir, rmrfAsync } from '../../../../../tools/test-helpers/temp-dir.js';

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function store(): Promise<EventStore> {
  const root = makeTempDir('design-unit-states-');
  cleanup.push(() => rmrfAsync(root));
  const events = new EventStore(path.join(root, 'state'));
  await events.initialize();
  cleanup.push(() => events.close());
  return events;
}

/** A requirement unit of feature `f` at a design version. The digest stands for the text. */
function requirement(feature: string, id: string, version: number, text: string): DesignUnitV1 {
  return { kind: 'requirement', reference: `${feature}#${id}@${version}`, feature, id, designVersion: version, title: id, text,
    digest: `sha256:${text.charCodeAt(0).toString(16).padStart(64, '0')}` };
}

const trigger = (sequence: number, timestamp: string) => ({ sequence, type: 'workflow.prepared', timestamp });

/** Version 1 of the workflow `old` with two requirements, then version 2 where only the text of the first requirement changes. */
function twoVersions(): DesignUnitRowSet {
  const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(3, '2026-12-01T00:00:00.000Z'),
    { designVersion: 1, units: [requirement('old', 'DR-1', 1, 'A'), requirement('old', 'DR-2', 1, 'B')], links: [] });
  return foldPreparedUnits(first, trigger(8, '2026-12-02T00:00:00.000Z'),
    { designVersion: 2, units: [requirement('old', 'DR-1', 2, 'C'), requirement('old', 'DR-2', 2, 'B')], links: [] });
}

describe('revised and superseded units', () => {
  /** A later design version marks the earlier version of a unit with a changed text as revised, and leaves an unchanged unit approved. */
  it('LaterDesignVersion_MarksTheChangedEarlierVersionRevised', () => {
    const rows = twoVersions();
    expect(rows.states.map(state => [state.reference, state.state, state.sequence])).toEqual([
      ['old#DR-1@1', 'approved', 3], ['old#DR-2@1', 'approved', 3],
      ['old#DR-1@2', 'approved', 8], ['old#DR-2@2', 'approved', 8],
      ['old#DR-1@1', 'revised', 8],
    ]);
    const third = foldPreparedUnits(rows, trigger(9, '2026-12-02T01:00:00.000Z'),
      { designVersion: 2, units: [requirement('old', 'DR-1', 2, 'C'), requirement('old', 'DR-2', 2, 'B')], links: [] });
    expect(third.states).toEqual(rows.states);
  });

  /** A unit of a later workflow names an earlier unit: the later rows hold the superseded state, the link and the exact reference. */
  it('SupersedingUnit_MarksTheEarlierUnitSuperseded_InItsOwnRows', () => {
    const earlier = twoVersions();
    const resolve = (reference: string) => resolveUnitReference(() => earlier, reference, '2026-12-03T00:00:00.000Z');
    const built = { designVersion: 1, units: [requirement('new', 'DR-1', 1, 'D')], links: [],
      supersedes: [{ from: 'new#DR-1@1', references: ['old#DR-1', 'old#DR-2@1'] }] };
    const rows = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(2, '2026-12-03T00:00:00.000Z'), built, resolve);
    expect(JSON.parse(rows.units[0]?.unit ?? '{}')).toMatchObject({ supersedes: ['old#DR-1@2', 'old#DR-2@1'] });
    expect(rows.links).toEqual([
      { kind: 'supersedes', from: 'new#DR-1@1', to: 'old#DR-1@2' },
      { kind: 'supersedes', from: 'new#DR-1@1', to: 'old#DR-2@1' },
    ]);
    expect(rows.states.map(state => [state.reference, state.state])).toEqual([
      ['new#DR-1@1', 'approved'], ['old#DR-1@2', 'superseded'], ['old#DR-2@1', 'superseded'],
    ]);
    const again = foldPreparedUnits(rows, trigger(5, '2026-12-03T01:00:00.000Z'), built, resolve);
    expect(again.states).toEqual(rows.states);
    expect(() => foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(2, 't'), { ...built,
      supersedes: [{ from: 'new#DR-1@1', references: ['old#DR-9'] }] }, resolve)).toThrow("names no unit of the store");
  });

  /** A reference with no version resolves to the newest version that was approved at or before the given time. */
  it('Resolve_ReferenceWithNoVersion_TakesTheNewestVersionAsOfTheTime', () => {
    const rows = twoVersions();
    expect(resolveUnitReference(() => rows, 'old#DR-1')).toBe('old#DR-1@2');
    expect(resolveUnitReference(() => rows, 'old#DR-1', '2026-12-01T12:00:00.000Z')).toBe('old#DR-1@1');
    expect(resolveUnitReference(() => rows, 'old#DR-1@1')).toBe('old#DR-1@1');
    expect(resolveUnitReference(() => rows, 'old#DR-1@3')).toBeUndefined();
    expect(resolveUnitReference(() => rows, 'old#DR-7')).toBeUndefined();
  });
});

describe('the unit store query', () => {
  /** On the store, a query with no version sees the new version only, and the old version keeps its states. */
  it('QueryWithNoVersion_SeesTheNewVersionOnly', async () => {
    const events = await store();
    events.replaceDesignUnits('old', twoVersions());
    const current = readDesignUnit(events, 'old#DR-1');
    expect(current?.unit).toMatchObject({ reference: 'old#DR-1@2', designVersion: 2, text: 'C' });
    expect(current?.states.map(state => state.state)).toEqual(['approved']);
    const earlier = readDesignUnit(events, 'old#DR-1@1');
    expect(earlier?.unit).toMatchObject({ reference: 'old#DR-1@1', text: 'A' });
    expect(earlier?.states.map(state => [state.state, state.trigger.sequence])).toEqual([['approved', 3], ['revised', 8]]);
    expect(readDesignUnit(events, 'old#DR-9')).toBeUndefined();
  });

  /** The states of a unit include the superseded state that a later workflow wrote, with that workflow as the trigger. */
  it('Query_IncludesTheSupersededStateOfALaterWorkflow', async () => {
    const events = await store();
    const earlier = twoVersions();
    events.replaceDesignUnits('old', earlier);
    events.replaceDesignUnits('new', foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(2, '2026-12-03T00:00:00.000Z'),
      { designVersion: 1, units: [requirement('new', 'DR-1', 1, 'D')], links: [], supersedes: [{ from: 'new#DR-1@1', references: ['old#DR-1'] }] },
      reference => resolveUnitReference(() => earlier, reference)));
    expect(readDesignUnit(events, 'old#DR-1')?.states).toEqual([
      { reference: 'old#DR-1@2', state: 'approved', timestamp: '2026-12-02T00:00:00.000Z',
        trigger: { streamId: 'old', sequence: 8, eventType: 'workflow.prepared' } },
      { reference: 'old#DR-1@2', state: 'superseded', timestamp: '2026-12-03T00:00:00.000Z',
        trigger: { streamId: 'new', sequence: 2, eventType: 'workflow.prepared' } },
    ]);
  });
});

describe('the supersedes check of a plan', () => {
  /** A value that names no unit of the store, or a unit of the same workflow, is a finding that names the entry. */
  it('UnknownOrOwnReference_IsAFinding_ThatNamesTheEntry', () => {
    const plan = { version: 1, requirements: [{ id: 'DR-1', supersedes: ['old#DR-1', 'old#DR-8'] }], tasks: [{
      id: 'T-01', title: 'Build', implements: ['DR-1'], blockedBy: [], files: ['a.ts'], testFiles: [], riskTier: 'low',
      boundaryTouching: false, testLayer: 'unit', acceptance: ['Works.'], instructions: 'Build.', parallelizable: false,
      supersedes: ['new#DR-1@1'] }] };
    const read = readDesignRecord(Buffer.from(`## Design & Rationale\n### DR-1: One\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`), 'plan.md');
    if (read.kind !== 'typed') throw new Error(JSON.stringify(read));
    const rows = twoVersions();
    const findings = supersedesFindings(read.snapshot, 'new', feature => feature === 'old' ? rows : EMPTY_DESIGN_UNIT_ROWS);
    expect(findings.map(finding => [finding.code, finding.requirementIds, finding.taskIds])).toEqual([
      ['UNKNOWN_SUPERSEDES', ['DR-1'], []],
      ['SUPERSEDES_OWN_WORKFLOW', [], ['T-01']],
    ]);
    expect(findings[0]?.message).toContain('old#DR-8');
  });
});

/** A test of the fold that reads the terminal states of the other streams from the store, as prepare does. */
function terminalIn(events: EventStore, feature: string, asOf: string): (reference: string) => string | undefined {
  return reference => terminalStateOf(ref => events.readDesignUnitStatesOf(ref), reference, { asOf, except: feature })?.state;
}

/** The fold of `stream` at a later time that supersedes the given references of the rows of `old`. */
function supersede(events: EventStore, stream: string, sequence: number, timestamp: string, references: readonly string[]): DesignUnitRowSet {
  const old = events.readDesignUnits('old');
  return foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(sequence, timestamp),
    { designVersion: 1, units: [requirement(stream, 'DR-1', 1, 'D')], links: [], supersedes: [{ from: `${stream}#DR-1@1`, references }] },
    reference => resolveUnitReference(() => old, reference, timestamp), terminalIn(events, stream, timestamp));
}

describe('terminal states', () => {
  /** A later workflow names an earlier version that is already revised. The fold writes no superseded row for it. */
  it('RevisedUnit_NamedByALaterWorkflow_GetsNoSupersededRow', async () => {
    const events = await store();
    events.replaceDesignUnits('old', twoVersions());
    const rows = supersede(events, 'new', 2, '2026-12-03T00:00:00.000Z', ['old#DR-1@1']);
    expect(rows.states.map(state => [state.reference, state.state])).toEqual([['new#DR-1@1', 'approved']]);
    events.replaceDesignUnits('new', rows);
    expect(readDesignUnit(events, 'old#DR-1@1')?.states.map(state => state.state)).toEqual(['approved', 'revised']);
  });

  /**
   * A new design version of a workflow whose unit a later workflow superseded writes no revised row for that unit.
   * The new version of the unit is approved, and the earlier version stays superseded.
   */
  it('SupersededUnit_NewDesignVersionOfItsWorkflow_GetsNoRevisedRow', async () => {
    const events = await store();
    const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(3, '2026-12-01T00:00:00.000Z'),
      { designVersion: 1, units: [requirement('old', 'DR-1', 1, 'A')], links: [] });
    events.replaceDesignUnits('old', first);
    events.replaceDesignUnits('new', supersede(events, 'new', 2, '2026-12-02T00:00:00.000Z', ['old#DR-1@1']));
    const second = foldPreparedUnits(first, trigger(8, '2026-12-03T00:00:00.000Z'),
      { designVersion: 2, units: [requirement('old', 'DR-1', 2, 'C')], links: [] }, undefined, terminalIn(events, 'old', '2026-12-03T00:00:00.000Z'));
    expect(second.states.map(state => [state.reference, state.state])).toEqual([['old#DR-1@1', 'approved'], ['old#DR-1@2', 'approved']]);
    events.replaceDesignUnits('old', second);
    expect(readDesignUnit(events, 'old#DR-1@1')?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', 'old'], ['superseded', 'new']]);
  });

  /** Two later workflows name the same unit. Only the first writes the superseded row. */
  it('SupersededUnit_NamedByASecondLaterWorkflow_GetsNoSecondSupersededRow', async () => {
    const events = await store();
    events.replaceDesignUnits('old', twoVersions());
    events.replaceDesignUnits('new', supersede(events, 'new', 2, '2026-12-03T00:00:00.000Z', ['old#DR-1']));
    const rows = supersede(events, 'newer', 2, '2026-12-04T00:00:00.000Z', ['old#DR-1@2']);
    expect(rows.states.map(state => [state.reference, state.state])).toEqual([['newer#DR-1@1', 'approved']]);
    events.replaceDesignUnits('newer', rows);
    expect(readDesignUnit(events, 'old#DR-1')?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', 'old'], ['superseded', 'new']]);
  });

  /**
   * The check refuses a value that names a revised or superseded unit. The message names the unit, its state and the unit that replaced it.
   * A unit that the same workflow superseded in an earlier capsule stays live for its next plan.
   */
  it('Check_ValueThatNamesATerminalUnit_IsAFinding_ThatNamesTheReplacement', async () => {
    const events = await store();
    events.replaceDesignUnits('old', twoVersions());
    events.replaceDesignUnits('new', supersede(events, 'new', 2, '2026-12-03T00:00:00.000Z', ['old#DR-2']));
    const plan = { version: 1, requirements: [{ id: 'DR-1', supersedes: ['old#DR-1@1', 'old#DR-2'] }], tasks: [{
      id: 'T-01', title: 'Build', implements: ['DR-1'], blockedBy: [], files: ['a.ts'], testFiles: [], riskTier: 'low',
      boundaryTouching: false, testLayer: 'unit', acceptance: ['Works.'], instructions: 'Build.', parallelizable: false }] };
    const read = readDesignRecord(Buffer.from(`## Design & Rationale\n### DR-1: One\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`), 'plan.md');
    if (read.kind !== 'typed') throw new Error(JSON.stringify(read));
    const options = { statesOf: (reference: string) => events.readDesignUnitStatesOf(reference) };
    const rowsOf = (feature: string) => events.readDesignUnits(feature);
    const findings = supersedesFindings(read.snapshot, 'newer', rowsOf, options);
    expect(findings.map(finding => [finding.code, finding.requirementIds])).toEqual([
      ['SUPERSEDES_NOT_LIVE', ['DR-1']], ['SUPERSEDES_NOT_LIVE', ['DR-1']],
    ]);
    expect(findings[0]?.message).toContain('old#DR-1@1 is revised');
    expect(findings[0]?.message).toContain('old#DR-1@2 replaced it');
    expect(findings[1]?.message).toContain('old#DR-2@2 is superseded');
    expect(findings[1]?.message).toContain('new#DR-1@1 replaced it');
    expect(supersedesFindings(read.snapshot, 'new', rowsOf, options).map(finding => finding.message))
      .toEqual([expect.stringContaining('old#DR-1@1 is revised')]);
  });
});
