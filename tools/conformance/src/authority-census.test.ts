/**
 * Self-test for the authority census. The guard inventory pairs this file with the census module.
 * The census reads the committed topology and reports one result for each boundary.
 */
import { describe, expect, it } from 'vitest';
import { runAuthorityCensus } from './authority-census.js';
import { topologyRows } from './authority-topology.js';

describe('authority census self-test', () => {
  /** The committed rows are the subject. The report length must equal that row count. */
  it('AuthorityCensus_CommittedRows_ReportsEveryBoundary', () => {
    const rows = topologyRows();
    const report = runAuthorityCensus(rows);
    expect(rows.length).toBeGreaterThan(0);
    expect(report.rowCount).toBe(rows.length);
    expect(report.evaluatedRows).toBe(rows.length);
    expect(report.representationCount).toBeGreaterThan(0);
  });
});
