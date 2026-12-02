// @oracle-sources: rows appended directly to a real SQLite store, the bytes of the export archive on disk
/** The export names each custodial row with no readable bundle reference, and it keeps the rows before the custody epoch as data. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { handleViewExport } from '../../../../../src/projections/views/lifecycle/export.js';
import { EventStore } from '../../../../../src/events/store.js';
import { makeTempDir, rmrfAsync } from '../../../../../tools/test-helpers/temp-dir.js';

const STREAM = 'export-custody';
const closes: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); });

/** A fresh store in a scratch state directory. The append and custody paths are real. */
async function fixture() {
  const state = makeTempDir('export-custody-'); const events = new EventStore(state); await events.initialize();
  closes.push(async () => { events.close(); await rmrfAsync(state); });
  return { state, events, backend: events.getAppender().ensureSqliteBackendSync() };
}

describe('export of settlement custody', () => {
  /** A row before the custody epoch exports as data. A custodial row with no or an unreadable bundle reference is a missing artifact. */
  it('HistoricalExport_ReportsIncompleteCustodyOnlyAfterTheCustodyEpoch', async () => {
    const f = await fixture();
    const type = 'orchestrate.intent_executed';
    const rows = [
      { schemaVersion: '1.0', data: { bundleRefs: 'old-format-data', next_actions: [{ verb: 'historical' }] } },
      { schemaVersion: '1.1', data: {} },
      { schemaVersion: '1.1', data: { bundleRefs: [{ digest: 'unreadable-reference' }] } },
    ];
    for (const [index, row] of rows.entries()) {
      f.backend.appendEvent(STREAM, {
        ...row, streamId: STREAM, sequence: index + 1, type, timestamp: '2026-11-27T00:00:00.000Z',
      });
    }
    const output = join(f.state, 'custody-diagnostics.zip');
    const result = await handleViewExport({ featureId: STREAM, output }, {
      stateDir: f.state, cwd: f.state, eventStore: f.events, enableTelemetry: false,
    });
    expect(result).toMatchObject({
      success: true,
      data: { missingArtifacts: [`bundles/${type}/2/bundleRefs`, `bundles/${type}/3/bundleRefs`] },
    });
    const archive = await readFile(output);
    expect(archive.includes(Buffer.from('"exportFormatVersion": 2'))).toBe(true);
    expect(archive.includes(Buffer.from('old-format-data'))).toBe(true);
    expect(archive.includes(Buffer.from('"next_actions":[{"verb":"historical"}]'))).toBe(true);
    expect(archive.includes(Buffer.from('unreadable-reference'))).toBe(true);
  });
});
